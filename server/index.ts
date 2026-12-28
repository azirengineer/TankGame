import { startServer } from './server.ts';

const port = Number(process.env.PORT) || 8787;
startServer(port).then(() => console.log(`Máy chủ Tăng Gác Đêm đang chạy ở cổng ${port}`), (error) => {
  console.error(error.code === 'EADDRINUSE' ? `Cổng ${port} đang được chương trình khác dùng.` : error);
  process.exit(1);
});
