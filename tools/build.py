#!/usr/bin/env python3
"""Run after changing content/projects.json, content/work.json or any image:

    python3 tools/build.py

It does three things, and running it again is always safe:

1. Makes a smaller copy (1000 px wide, "-1000.jpg") of every large image, so
   phones and ordinary screens don't download the full-size file. The copy is
   recorded as "small" next to the image's "src".
2. Sets every image's "ratio" to the file's real pixel size.
3. Writes one page per project into projects/ (projects/oils.html and so on)
   from tools/project-template.html. Each page carries its own title,
   summary and picture, so a link sent in a message or an application shows
   a proper preview.
4. Writes sitemap.xml (every page, for Google) from the same list.

Needs Python 3 with Pillow (pip install pillow).
"""
import html
import json
import os
import sys

from PIL import Image, ImageOps

SITE = 'https://rogernicholas.eu/'
SMALL = 1000  # width of the smaller copies, in pixels

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def path(rel):
    return os.path.join(ROOT, rel)


def small_name(src):
    base, ext = os.path.splitext(src)
    return base + '-%d.jpg' % SMALL


def is_small_copy(src):
    return os.path.splitext(src)[0].endswith('-%d' % SMALL)


def prepare(img):
    """Fill in ratio and small for one image entry; returns True if changed."""
    src = img.get('src')
    if not src or '://' in src or is_small_copy(src) or not os.path.exists(path(src)):
        return False
    before = dict(img)
    with Image.open(path(src)) as im:
        im = ImageOps.exif_transpose(im)
        w, h = im.size
        img['ratio'] = '%d / %d' % (w, h)
        if w > SMALL * 1.1:
            dest = small_name(src)
            if not os.path.exists(path(dest)) or os.path.getmtime(path(dest)) < os.path.getmtime(path(src)):
                copy = im.convert('RGB').resize((SMALL, round(h * SMALL / w)), Image.LANCZOS)
                copy.save(path(dest), 'JPEG', quality=82, optimize=True, progressive=True,
                          icc_profile=im.info.get('icc_profile'))
                print('  made', dest)
            img['small'] = dest
        else:
            img.pop('small', None)
    # keep "small" right under "src", where it is easy to see
    if 'small' in img:
        order = list(img.items())
        img.clear()
        for k, v in order:
            if k != 'small':
                img[k] = v
            if k == 'src':
                img['small'] = dict(order)['small']
    return list(img.items()) != list(before.items())


def load(rel):
    with open(path(rel), encoding='utf-8') as f:
        return json.load(f)


def save(rel, data):
    with open(path(rel), 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write('\n')


def images():
    changed = False
    projects = load('content/projects.json')
    for p in projects.get('projects', []):
        for img in p.get('images', []) + ([p['cover']] if p.get('cover') else []):
            changed |= prepare(img)
    if changed:
        save('content/projects.json', projects)
        print('updated content/projects.json')
    works = load('content/work.json')
    changed = False
    for w in works.get('works', []):
        changed |= prepare(w)
    if changed:
        save('content/work.json', works)
        print('updated content/work.json')
    return projects


def pages(projects):
    with open(path('tools/project-template.html'), encoding='utf-8') as f:
        template = f.read()
    os.makedirs(path('projects'), exist_ok=True)
    made = set()
    for p in projects.get('projects', []):
        slug = p['slug']
        first = (p.get('images') or [{}])[0]
        picture = first.get('small') or first.get('src')
        meta = ''
        if picture:
            w, h = (first.get('ratio') or '0 / 0').replace(' ', '').split('/')
            if first.get('small'):
                h, w = round(int(h) * SMALL / int(w)), SMALL
            meta = (
                '<meta property="og:image" content="%s">\n'
                '<meta property="og:image:width" content="%s">\n'
                '<meta property="og:image:height" content="%s">\n'
                '<meta property="og:image:alt" content="%s">\n'
                '<meta name="twitter:card" content="summary_large_image">\n'
            ) % (SITE + picture, w, h, html.escape(first.get('alt') or p['title']))
        else:
            meta = '<meta name="twitter:card" content="summary">\n'
        page = (template
                .replace('{{slug}}', html.escape(slug))
                .replace('{{title}}', html.escape(p['title']))
                .replace('{{description}}', html.escape(p.get('summary') or 'Roger Nicholas, Prague.'))
                .replace('{{url}}', SITE + 'projects/' + slug + '.html')
                .replace('{{image_meta}}', meta))
        name = slug + '.html'
        out = path('projects/' + name)
        old = open(out, encoding='utf-8').read() if os.path.exists(out) else None
        if page != old:
            with open(out, 'w', encoding='utf-8') as f:
                f.write(page)
            print('  wrote projects/' + name)
        made.add(name)
    # pages of projects that no longer exist
    for name in os.listdir(path('projects')):
        if name.endswith('.html') and name not in made:
            os.remove(path('projects/' + name))
            print('  removed projects/' + name)
    return sorted(made)


def sitemap(project_pages):
    """sitemap.xml lists every page, so search engines find all of them."""
    urls = [SITE, SITE + 'home.html', SITE + 'cv.html']
    urls += [SITE + 'projects/' + name for name in project_pages]
    xml = ('<?xml version="1.0" encoding="UTF-8"?>\n'
           '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
           + ''.join('  <url><loc>%s</loc></url>\n' % html.escape(u) for u in urls)
           + '</urlset>\n')
    old = open(path('sitemap.xml'), encoding='utf-8').read() if os.path.exists(path('sitemap.xml')) else None
    if xml != old:
        with open(path('sitemap.xml'), 'w', encoding='utf-8') as f:
            f.write(xml)
        print('  wrote sitemap.xml')


if __name__ == '__main__':
    os.chdir(ROOT)
    sitemap(pages(images()))
    print('done')
    sys.exit(0)
