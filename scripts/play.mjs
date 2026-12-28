// Chạy cùng lúc trang game (Vite) và máy chủ phòng online. Một bên dừng thì dừng cả hai.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('..', import.meta.url));
const run = (...args) => spawn(process.execPath, args, { cwd, stdio: 'inherit' });
const children = [run('server/index.ts'), run('node_modules/vite/bin/vite.js', '--host', ...process.argv.slice(2))];

let stopping = false;
const stop = (code) => {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  process.exitCode = code;
};
for (const child of children) child.on('exit', (code) => {
  if (!stopping && code) console.error('\nKhông chạy được. Nếu game đang mở ở cửa sổ khác, hãy đóng cửa sổ đó rồi thử lại.');
  stop(code ?? 0);
});
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stop(0));
