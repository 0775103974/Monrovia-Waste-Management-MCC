'use strict';

const { handleApi } = require('../server/api');

module.exports = async (req, res) => {
  const url = new URL(req.url, `https://${req.headers.host || 'localhost'}`);
  await handleApi(req, res, url);
};
