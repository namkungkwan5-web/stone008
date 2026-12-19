import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.joiplay.web',
  appName: 'JoiPlay Web',
  webDir: 'dist',
  server: {
    // 배포 앱은 로컬 dist를 사용하며, 개발 중에는 Vite 서버를 별도로 사용한다.
    androidScheme: 'https',
  },
};

export default config;
