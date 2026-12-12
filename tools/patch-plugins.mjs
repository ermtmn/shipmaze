// Capacitor 9 (AGP 9) uyumluluk yaması: bazı topluluk eklentileri eski `proguard-android.txt` kullanıyor,
// yeni Android Gradle eklentisi bunu reddediyor. npm install sonrası otomatik çalışır (postinstall).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const files = ['node_modules/@capacitor-community/in-app-review/android/build.gradle'];
for (const f of files) {
  if (!existsSync(f)) continue;
  const s = readFileSync(f, 'utf8');
  const t = s.replaceAll("getDefaultProguardFile('proguard-android.txt')", "getDefaultProguardFile('proguard-android-optimize.txt')");
  if (t !== s) {
    writeFileSync(f, t);
    console.log(`patched ${f}`);
  }
}
