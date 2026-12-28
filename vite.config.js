import { createSocket } from 'node:dgram';
import { defineConfig } from 'vite';

/** IP của máy này trên mạng Wi-Fi/LAN: hỏi hệ điều hành sẽ dùng card mạng nào (không gửi gói tin nào). */
function lanAddress() {
  return new Promise((resolve) => {
    const socket = createSocket('udp4');
    const done = (value) => { socket.close(); resolve(value); };
    socket.once('error', () => done(null));
    socket.connect(53, '8.8.8.8', () => done(socket.address().address));
  });
}

// Trang mở bằng localhost không tự biết IP của máy, nên hỏi địa chỉ này để tạo mã QR.
const lanUrl = {
  name: 'lan-url',
  configureServer(server) {
    server.middlewares.use('/__lan', async (_, res) => {
      const ip = await lanAddress();
      const port = server.httpServer?.address()?.port;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ url: ip && port ? `http://${ip}:${port}/` : null }));
    });
  },
};

export default defineConfig({ base: './', build: { outDir: 'dist' }, plugins: [lanUrl],
  // Không tải lại trang đang chơi mỗi khi đóng gói app.
  server: { watch: { ignored: ['**/android/**', '**/ios/**', '**/dist/**'] } },
});
