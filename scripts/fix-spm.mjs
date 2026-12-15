// SPM paket kimliği çakışması düzeltmesi (D-63): yerel paketin kimliği klasör adıdır. "@capacitor-firebase/app-check"
// klasörü "app-check" adını taşır ve Google'ın AppCheckCore deposu "app-check" ile çakışır
// ("product 'AppCheckCore' ... not found in package 'app-check'"). `npx cap sync ios` sonrasında eklenti farklı adlı
// bir klasöre kopyalanır ve CapApp-SPM/Package.swift o klasörü gösterir. Her `cap sync` sonrası çalıştırılmalı.
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const SPM = 'ios/App/CapApp-SPM';
const SRC = 'node_modules/@capacitor-firebase/app-check';
const DST = `${SPM}/vendor/capacitor-firebase-app-check`;
const pkg = `${SPM}/Package.swift`;

if (!existsSync(SRC)) process.exit(0);
rmSync(DST, { recursive: true, force: true });
cpSync(SRC, DST, { recursive: true, filter: (p) => !/\/(node_modules|android|dist|src)(\/|$)/.test(p.slice(SRC.length)) });
// eklentinin kendi Package.swift'i Capacitor'a node_modules konumuna göre göreli yol verir; yeni konuma göre düzelt
const ppkg = `${DST}/Package.swift`;
writeFileSync(ppkg, readFileSync(ppkg, 'utf8').replace(/path: "[^"]*symlinks\/capacitor-ios"/, 'path: "../../symlinks/capacitor-ios"'));
const s = readFileSync(pkg, 'utf8');
const out = s.replace('path: "../../../node_modules/@capacitor-firebase/app-check"', 'path: "vendor/capacitor-firebase-app-check"');
writeFileSync(pkg, out);
console.log(out === s ? 'fix-spm: değişiklik yok' : 'fix-spm: app-check paketi vendor/capacitor-firebase-app-check');
