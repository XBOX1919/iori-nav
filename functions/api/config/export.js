// functions/api/config/export.js
import { isAdminAuthenticated, errorResponse } from '../../_middleware';
import { fetchBookmarkExport } from '../../lib/bookmark-export';
import { buildNetscapeBookmarkHtml } from '../../lib/bookmark-html-export';
import { serverErrorResponse } from '../../lib/utils';

const HTML_FORMATS = new Set(['html', 'bookmark', 'bookmarks']);

export async function onRequestGet(context) {
  const { request, env } = context;

  if (!(await isAdminAuthenticated(request, env))) {
    return errorResponse('Unauthorized', 401);
  }

  const url = new URL(request.url);
  const includePrivate = url.searchParams.get('include_private') === 'true';
  const format = (url.searchParams.get('format') || 'json').toLowerCase();

  try {
    const exportData = await fetchBookmarkExport(env, { includePrivate });

    // 浏览器书签格式：Chrome / Edge / Firefox 可直接「导入书签」
    if (HTML_FORMATS.has(format)) {
      const html = buildNetscapeBookmarkHtml(exportData, {
        rootFolderName: env.BOOKMARK_EXPORT_FOLDER_NAME || '书签栏'
      });
      const dateStamp = new Date().toISOString().slice(0, 10);

      return new Response(html, {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Disposition': `attachment; filename="bookmarks-${dateStamp}.html"`,
          'Cache-Control': 'no-store, max-age=0'
        }
      });
    }

    const jsonData = JSON.stringify(exportData, null, 2);

    return new Response(jsonData, {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': 'attachment; filename="config.json"',
        'Cache-Control': 'no-store, max-age=0'
      }
    });
  } catch (e) {
    return serverErrorResponse('Failed to export config', e);
  }
}