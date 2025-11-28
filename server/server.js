const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const url = require('url');
const { spawn } = require('child_process');

const app = express();
const server = http.createServer(app);

// Dedicated WebSocket server to handle upgrade requests and spawn ffmpeg per connection
const wss = new WebSocket.Server({ noServer: true });

// Handle WS upgrade only for path /stream
server.on('upgrade', (request, socket, head) => {
  const { pathname, query } = url.parse(request.url, true);
  if (pathname !== '/stream') {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit('connection', ws, request, query);
  });
});

function startFfmpeg(rtspUrl) {
  return spawn('ffmpeg', [
    '-rtsp_transport', 'tcp',
    '-i', rtspUrl,
    // Transcode to mpeg1video for JSMpeg
    '-f', 'mpeg1video',
    '-b:v', '800k',
    '-r', '25',
    '-'
  ], { stdio: ['ignore', 'pipe', 'inherit'] });
}

wss.on('connection', (ws, request, query) => {
  const rtspUrl = (query && query.url) ? decodeURIComponent(query.url) : process.env.RTSP_URL;
  if (!rtspUrl) {
    ws.close();
    return;
  }
  console.log('New WS client connected for', rtspUrl);

  // Send JSMpeg header (magic "jsmp" + width + height). Use a safe default.
  const streamHeader = Buffer.alloc(8);
  streamHeader.write('jsmp');
  streamHeader.writeUInt16BE(640, 4);
  streamHeader.writeUInt16BE(360, 6);
  try { ws.send(streamHeader); } catch (e) {}

  const ffmpeg = startFfmpeg(rtspUrl);

  // Pipe ffmpeg output to ws
  ffmpeg.stdout.on('data', (chunk) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(chunk);
    }
  });

  const cleanUp = () => {
    try { ffmpeg.kill('SIGKILL'); } catch(e) {}
  };

  ws.on('close', () => {
    console.log('WS client closed');
    cleanUp();
  });

  ffmpeg.on('close', () => {
    try { ws.close(); } catch(e) {}
  });
});

app.get('/', (req, res) => {
  res.send('RTSP -> WebSocket (JSMpeg) relay running. Connect via ws://<host>:<port>/stream?url=<rtsp-encoded>');
});

const PORT = process.env.PORT || 9999;
server.listen(PORT, () => console.log(`Server listening on ${PORT}`));