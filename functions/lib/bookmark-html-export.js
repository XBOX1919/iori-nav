// functions/lib/bookmark-html-export.js
// 把分类与书签渲染成浏览器通用书签文件（Netscape Bookmark File Format）
// Chrome / Edge / Firefox / Safari 的「导入书签」都能直接读取

import { escapeHTML, sanitizeUrl } from './utils';

function toKey(value) {
    const key = value === null || value === undefined ? '' : String(value).trim();
    return key === '' ? '0' : key;
}

function plainText(value, fallback = '') {
    const text = String(value ?? '').replace(/\s+/g, ' ').trim();
    return text || fallback;
}

function iconAttr(logo) {
    // 只接受 http(s)，站内相对路径在书签文件里没有意义
    const href = sanitizeUrl(logo);
    return href ? ` ICON="${escapeHTML(href)}"` : '';
}

/**
 * 生成 Netscape 格式书签 HTML
 * @param {{category?: Array, sites?: Array}} data - fetchBookmarkExport 的返回结构
 * @param {{now?: number, rootFolderName?: string}} [options]
 * @returns {string}
 */
export function buildNetscapeBookmarkHtml(data, options = {}) {
    const categories = Array.isArray(data?.category) ? data.category : [];
    const sites = Array.isArray(data?.sites) ? data.sites : [];
    const nowSeconds = Number.isFinite(options.now) ? Math.floor(options.now) : Math.floor(Date.now() / 1000);
    const rootFolderName = plainText(options.rootFolderName, '书签栏');

    // 分类索引：重复或非法（0 / 空）的 ID 直接丢弃
    const catById = new Map();
    for (const category of categories) {
        const key = toKey(category?.id);
        if (key === '0' || catById.has(key)) continue;
        catById.set(key, category);
    }

    // 父级不存在或自我引用时降级到根，避免整棵树丢失
    const parentByKey = new Map();
    for (const [key, category] of catById) {
        let parentKey = toKey(category?.parent_id);
        if (parentKey === key || (parentKey !== '0' && !catById.has(parentKey))) parentKey = '0';
        parentByKey.set(key, parentKey);
    }

    // 环形父级（A→B→A）会让整棵子树无法从根到达，直接把这些分类提到根，数据不丢
    const inCycle = new Set();
    for (const startKey of catById.keys()) {
        const path = [];
        const seenAt = new Map();
        let cursor = startKey;
        while (cursor !== '0' && catById.has(cursor)) {
            if (seenAt.has(cursor)) {
                for (let i = seenAt.get(cursor); i < path.length; i++) inCycle.add(path[i]);
                break;
            }
            seenAt.set(cursor, path.length);
            path.push(cursor);
            cursor = parentByKey.get(cursor) || '0';
        }
    }
    for (const key of inCycle) parentByKey.set(key, '0');

    const childCats = new Map();
    for (const key of catById.keys()) {
        const parentKey = parentByKey.get(key) || '0';
        if (!childCats.has(parentKey)) childCats.set(parentKey, []);
        childCats.get(parentKey).push(key);
    }

    const childSites = new Map();
    const rootSites = [];
    for (const site of sites) {
        const url = sanitizeUrl(site?.url);
        if (!url) continue; // 非 http(s) 的书签写进去浏览器也会拒绝
        const catKey = toKey(site?.catelog_id);
        if (catKey === '0' || !catById.has(catKey)) {
            rootSites.push(site);
            continue;
        }
        if (!childSites.has(catKey)) childSites.set(catKey, []);
        childSites.get(catKey).push(site);
    }

    function siteLines(site, indent) {
        const url = sanitizeUrl(site?.url);
        const name = plainText(site?.name, url);
        const lines = [
            `${indent}<DT><A HREF="${escapeHTML(url)}" ADD_DATE="${nowSeconds}"${iconAttr(site?.logo)}>${escapeHTML(name)}</A>`
        ];
        const desc = plainText(site?.desc);
        if (desc) lines.push(`${indent}<DD>${escapeHTML(desc)}`);
        return lines;
    }

    function folderLines(name, indent, bodyLines) {
        const lines = [`${indent}<DT><H3 ADD_DATE="${nowSeconds}">${escapeHTML(name)}</H3>`, `${indent}<DL><p>`];
        lines.push(...bodyLines);
        lines.push(`${indent}</DL><p>`);
        return lines;
    }

    function categoryLines(key, indent, stack) {
        if (stack.has(key)) return []; // 环形父级：跳过，不递归死循环
        const category = catById.get(key);
        if (!category) return [];

        const next = new Set(stack);
        next.add(key);

        const inner = indent + '    ';
        const body = [];
        for (const childKey of childCats.get(key) || []) {
            body.push(...categoryLines(childKey, inner, next));
        }
        for (const site of childSites.get(key) || []) {
            body.push(...siteLines(site, inner));
        }
        return folderLines(plainText(category?.catelog, '未命名分类'), indent, body);
    }

    const barBody = [];
    for (const key of childCats.get('0') || []) {
        barBody.push(...categoryLines(key, '        ', new Set()));
    }
    for (const site of rootSites) {
        barBody.push(...siteLines(site, '        '));
    }

    const lines = [
        '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
        '<!-- This is an automatically generated file.',
        '     It will be read and overwritten.',
        '     DO NOT EDIT! -->',
        '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
        '<TITLE>Bookmarks</TITLE>',
        '<H1>Bookmarks</H1>',
        '<DL><p>',
        `    <DT><H3 ADD_DATE="${nowSeconds}" LAST_MODIFIED="${nowSeconds}" PERSONAL_TOOLBAR_FOLDER="true">${escapeHTML(rootFolderName)}</H3>`,
        '    <DL><p>',
        ...barBody,
        '    </DL><p>',
        '</DL><p>',
        ''
    ];

    return lines.join('\n');
}