const express = require('express');
const config = require('./config');

function startKeepAlive(getClient = () => null) {
  const app = express();
  app.get('/', (req, res) => {
    try {
      const views = require('./dashboard/views');
      res.send(views.landing());
    } catch {
      res.send('🤖 Bot đang online 24/24!');
    }
  });
  app.get('/health', (req, res) => res.set('Cache-Control', 'no-store').json({
    status: 'online', version: require('../package.json').version, uptime: process.uptime(),
    discordReady: !!getClient()?.isReady(),
    migration1073: require('./migrations/retireIntegration').status(),
    lieng: {
      webConfigured: !!require('./lieng/view').tableLink('1'),
      boardConfirmed: require('./lieng/service').service.hasLargeBoard(),
    },
    ai: { ...require('./utils/aiVps').health(), cleanup: require('./migrations/retireAiCache').status() },
  }));

  try {
    require('./dashboard').mount(app);
  } catch (e) {
    console.warn('[dashboard] không bật được:', e?.message);
  }

  const server = app.listen(config.port, () => {
    console.log(`🌐 Keep-alive server chạy ở port ${config.port}`);
  });
  return { app, server };
}

if (require.main === module) {
  startKeepAlive();
}

module.exports = { startKeepAlive };
