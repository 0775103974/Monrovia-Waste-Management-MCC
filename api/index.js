'use strict';

const { handleApi } = require('../server/api');

module.exports = async (req, res) => {
  const url = new URL(
    req.url,
    `https://${req.headers.host || 'localhost'}`
  );

  const originalPath = url.searchParams.get('path');

  if (originalPath && originalPath.startsWith('/api/')) {
    url.pathname = originalPath;
    url.searchParams.delete('path');
  }

  await handleApi(req, res, url);
};
