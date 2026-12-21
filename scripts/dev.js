const { spawn } = require('child_process');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const backendDir = path.join(rootDir, 'backend');
const frontendDir = path.join(rootDir, 'frontend');
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const children = [];

function startService(label, command, args, cwd) {
    const child = spawn(command, args, {
        cwd,
        stdio: ['inherit', 'pipe', 'pipe'],
        shell: isWin,
    });

    const prefix = (stream, isErr = false) => {
        let buffer = '';
        stream.on('data', (chunk) => {
            buffer += chunk.toString();
            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() || '';
            for (const line of lines) {
                const out = `[${label}] ${line}\n`;
                if (isErr) process.stderr.write(out);
                else process.stdout.write(out);
            }
        });
        stream.on('end', () => {
            if (buffer) {
                const out = `[${label}] ${buffer}\n`;
                if (isErr) process.stderr.write(out);
                else process.stdout.write(out);
            }
        });
    };

    prefix(child.stdout, false);
    prefix(child.stderr, true);

    child.on('exit', (code) => {
        console.log(`[${label}] Đã dừng (exit code: ${code ?? 0}).`);
    });

    children.push(child);
    return child;
}

console.log('=======================================================');
console.log('🚀 Đang khởi động đồng thời StudyAI Server & Client...');
console.log('👉 Backend (Server):  http://localhost:5000');
console.log('👉 Frontend (Client): http://localhost:5173');
console.log('💡 Nhấn Ctrl + C để dừng cả hai dịch vụ.');
console.log('=======================================================');

startService('SERVER', 'node', ['server.js'], backendDir);
startService('CLIENT', npmCmd, ['run', 'dev'], frontendDir);

let shuttingDown = false;
function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log('\n🛑 Đang dừng Server và Client...');
    for (const child of children) {
        if (!child.killed && child.pid) {
            if (isWin) {
                spawn('taskkill', ['/pid', String(child.pid), '/f', '/t'], { stdio: 'ignore' });
            } else {
                child.kill('SIGTERM');
            }
        }
    }
    setTimeout(() => process.exit(0), 500);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

