const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 8080;
const SLICER_URL = 'https://github.com/prusa3d/PrusaSlicer/releases/download/version_2.9.5/PrusaSlicer-2.9.5.zip';

// In-memory data
let logs = [];
let metrics = {}; // { "PC_NAME": { stage: "DONE", ip: "1.2.3.4", lastSeen: "..." } }

function getLocalIp() {
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                return iface.address;
            }
        }
    }
    return '127.0.0.1';
}

const SERVER_IP = getLocalIp();

function addLog(msg) {
    const time = new Date().toLocaleTimeString();
    logs.push(`[${time}] ${msg}`);
    if (logs.length > 50) logs.shift();
}

const installerContent = `@echo off
setlocal
set "SERVER_URL=http://${SERVER_IP}:${PORT}/api/metrics"
set "PC_NAME=%COMPUTERNAME%"

echo Initializing Installer...

:: Helper for reporting
set "REPORT=curl -s -X POST %SERVER_URL% -H "Content-Type: application/json" -d"

%REPORT% "{\\"client\\":\\"%PC_NAME%\\",\\"stage\\":\\"START\\"}"

echo Downloading PrusaSlicer...
%REPORT% "{\\"client\\":\\"%PC_NAME%\\",\\"stage\\":\\"DOWNLOADING\\"}"
curl -L -o slicer.zip "${SLICER_URL}"

echo Download complete.
%REPORT% "{\\"client\\":\\"%PC_NAME%\\",\\"stage\\":\\"DOWNLOADED\\"}"

echo Extracting...
%REPORT% "{\\"client\\":\\"%PC_NAME%\\",\\"stage\\":\\"EXTRACTING\\"}"
powershell -Command "Expand-Archive -Path 'slicer.zip' -DestinationPath 'PrusaSlicer' -Force"

echo Installation Finished.
%REPORT% "{\\"client\\":\\"%PC_NAME%\\",\\"stage\\":\\"DONE\\"}"

pause
`;

const server = http.createServer((req, res) => {
    addLog(`${req.method} ${req.url} from ${req.socket.remoteAddress}`);

    if (req.url === '/' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        
        const metricsHtml = Object.entries(metrics).map(([name, data]) => `
            <div class="metric-row">
                <span class="pc-name">${name}</span>
                <span class="pc-ip">${data.ip}</span>
                <span class="pc-stage stage-${data.stage}">${data.stage}</span>
                <span class="pc-time">${data.lastSeen}</span>
            </div>
        `).join('');

        res.end(`
            <!DOCTYPE html>
            <html>
            <head>
                <title>INSTALLER CONTROL PANEL</title>
                <meta http-equiv="refresh" content="2">
                <style>
                    body { background: #f4f7f6; color: #333; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; display: flex; flex-direction: column; align-items: center; padding: 20px; margin: 0; }
                    .card { background: #ffffff; border-radius: 8px; border: 1px solid #e0e0e0; padding: 25px; width: 90%; max-width: 800px; box-shadow: 0 4px 6px rgba(0,0,0,0.05); }
                    h1 { text-align: center; color: #0062cc; margin-top: 0; border-bottom: 2px solid #0062cc; padding-bottom: 15px; }
                    h3 { color: #0062cc; border-left: 4px solid #0062cc; padding-left: 10px; margin-top: 25px; }
                    .box { background: #fafafa; border: 1px solid #ddd; border-radius: 4px; padding: 15px; height: 250px; overflow-y: auto; margin-bottom: 20px; font-size: 14px; }
                    .metrics-header { display: flex; justify-content: space-between; font-weight: bold; border-bottom: 2px solid #eee; margin-bottom: 10px; padding-bottom: 8px; color: #555; }
                    .metric-row { display: flex; justify-content: space-between; margin-bottom: 8px; padding-bottom: 8px; border-bottom: 1px solid #f0f0f0; align-items: center; }
                    .pc-name { width: 25%; font-weight: 600; }
                    .pc-ip { width: 20%; color: #888; }
                    .pc-stage { width: 25%; text-align: center; font-weight: bold; padding: 4px 8px; border-radius: 4px; font-size: 12px; }
                    .pc-time { width: 30%; text-align: right; color: #999; }
                    
                    .stage-START { background: #fff3cd; color: #856404; }
                    .stage-DOWNLOADING { background: #d1ecf1; color: #0c5460; }
                    .stage-DOWNLOADED { background: #d4edda; color: #155724; }
                    .stage-EXTRACTING { background: #f8d7da; color: #721c24; }
                    .stage-DONE { background: #0062cc; color: #ffffff; box-shadow: 0 2px 4px rgba(0,98,204,0.3); }

                    .info { margin-bottom: 30px; text-align: center; padding: 20px; background: #e9ecef; border-radius: 6px; }
                    .server-ip { font-size: 1.4em; font-weight: bold; color: #0062cc; }
                    .btn { display: inline-block; background: #0062cc; color: #fff; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: 600; margin-top: 15px; transition: background 0.2s; cursor: pointer; border: none; }
                    .btn:hover { background: #004a99; }

                    .cmd-list { background: #2b2b2b; color: #f8f8f2; padding: 15px; border-radius: 4px; font-family: 'Consolas', monospace; font-size: 13px; line-height: 1.6; position: relative; }
                    .cmd-item { margin-bottom: 10px; border-bottom: 1px solid #444; padding-bottom: 5px; }
                    .cmd-label { color: #66d9ef; font-weight: bold; }
                    
                    .copy-btn { position: absolute; top: 10px; right: 10px; background: #444; color: #fff; border: none; padding: 5px 10px; border-radius: 3px; cursor: pointer; font-size: 11px; }
                    .copy-btn:hover { background: #666; }
                </style>
                <script>
                    function copyCmd() {
                        const cmd = "curl -O http://${SERVER_IP}:${PORT}/get && install.bat";
                        navigator.clipboard.writeText(cmd);
                        const btn = document.getElementById('copyBtn');
                        btn.innerText = 'COPIED!';
                        setTimeout(() => btn.innerText = 'COPY COMMAND', 2000);
                    }
                </script>
            </head>
            <body>
                <div class="card">
                    <h1>Network Installer Control Panel</h1>
                    
                    <div class="info">
                        SERVER ADDRESS: <span class="server-ip">${SERVER_IP}:${PORT}</span><br>
                        <a href="/get" class="btn">Download Installer (.bat)</a>
                    </div>

                    <h3>How to Install on Client PC</h3>
                    <div class="cmd-list">
                        <button id="copyBtn" class="copy-btn" onclick="copyCmd()">COPY COMMAND</button>
                        <div class="cmd-item">
                            <span class="cmd-label"># Run this in CMD:</span><br>
                            curl -O http://${SERVER_IP}:${PORT}/get && install.bat
                        </div>
                    </div>
                    
                    <h3>Live Installer Progress</h3>
                    <div class="box">
                        <div class="metrics-header">
                            <span class="pc-name">CLIENT NAME</span>
                            <span class="pc-ip">IP ADDRESS</span>
                            <span class="pc-stage">CURRENT STAGE</span>
                            <span class="pc-time">LAST UPDATE</span>
                        </div>
                        ${metricsHtml || '<div style="text-align:center; padding: 40px; color:#999">No active installations detected.</div>'}
                    </div>

                </div>
            </body>
            </html>
        `);
    } else if (req.url === '/get' && req.method === 'GET') {
        res.writeHead(200, {
            'Content-Type': 'application/octet-stream',
            'Content-Disposition': 'attachment; filename="install.bat"'
        });
        res.end(installerContent);
    } else if (req.url === '/api/metrics' && req.method === 'POST') {
        let body = '';
        req.on('data', chunk => body += chunk.toString());
        req.on('end', () => {
            try {
                const data = JSON.parse(body);
                if (data.client && data.stage) {
                    metrics[data.client] = {
                        stage: data.stage,
                        ip: req.socket.remoteAddress.replace('::ffff:', ''),
                        lastSeen: new Date().toLocaleTimeString()
                    };
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ status: 'ok' }));
                } else {
                    res.writeHead(400);
                    res.end('Missing fields');
                }
            } catch (e) {
                res.writeHead(400);
                res.end('Invalid JSON');
            }
        });
    } else {
        res.writeHead(404);
        res.end('Not Found');
    }
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running at http://${SERVER_IP}:${PORT}`);
    console.log(`Installer available at http://${SERVER_IP}:${PORT}/get`);
});
