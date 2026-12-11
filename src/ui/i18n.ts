/** Arayüz metinleri. Faz 1: Türkçe; İngilizce anahtar yapısı hazır (dil listesi ürün sahibinde açık). */
const tr = {
  'app.disclaimer': 'Eğitim amaçlı bir oyundur. Haritalar gerçek seyirde kullanılamaz.',
  'app.play': 'Oyna',
  'app.levels': 'Bölümler',
  'app.calibrate': 'Eğimi kalibre et',
  'app.devmode': 'Geliştirici modu: klavye açık (← → dümen, ↑ ↓ makine)',

  'sensor.title': 'Eğim kontrolü',
  'sensor.body': 'Dümeni telefonu sağa ve sola eğerek kullanacaksın. Başlamak için hareket sensörüne izin ver.',
  'sensor.enable': 'Eğim kontrolünü aç',
  'sensor.requesting': 'İzin bekleniyor…',
  'sensor.denied': 'Hareket sensörü izni verilmedi. Oyun eğimle oynandığı için izin gerekli. iPhone’da: sayfayı kapatıp yeniden aç, izin sorusuna “İzin Ver” de. Soru çıkmazsa Ayarlar → Safari → Gelişmiş → Web Sitesi Verileri’nden bu siteyi sil ve tekrar dene.',
  'sensor.unsupported': 'Bu cihaz veya tarayıcı eğim verisi göndermiyor. Oyun telefon eğimiyle oynanır; lütfen hareket sensörü olan bir telefonda Safari veya Chrome ile aç.',
  'sensor.insecure': 'Eğim sensörü yalnızca güvenli (https://) bağlantıda çalışır. Oyunu https adresinden aç.',
  'sensor.retry': 'Tekrar dene',
  'sensor.dev_continue': 'Klavye ile devam et (geliştirici)',

  'calib.title': 'Kalibrasyon',
  'calib.body': 'Telefonu oynarken tutacağın rahat pozisyonda, düz tut. Hazır olunca “Nötr ayarla”ya dokun.',
  'calib.set': 'Nötr ayarla',
  'calib.check': 'Şimdi telefonu sağa eğ: gösterge SANCAK’a, sola eğ: İSKELE’ye gitmeli.',
  'calib.done': 'Tamam',
  'calib.sensitivity': 'Hassasiyet',

  'brief.start': 'Seyre başla',
  'brief.ship': 'Gemi',
  'brief.goal': 'Hedef',
  'brief.weather': 'Hava',
  'brief.target_time': 'Hedef süre',
  'brief.goal.reach_zone': 'İşaretli varış bölgesine ulaş.',
  'brief.goal.dock': 'İskeleye yanaş: bölgeye yavaş ve doğru yönde gir.',
  'brief.risks': 'Dikkat',

  'hud.dist': 'Kalan',
  'hud.speed': 'Hız',
  'hud.port': 'İSKELE',
  'hud.stbd': 'SANCAK',
  'hud.too_fast': 'Çok hızlı! Yanaşmak için yavaşla.',
  'hud.wrong_heading': 'Yön yanlış — burnu iskele yönüne çevir.',
  'hud.sensor_lost': 'Eğim verisi kesildi',

  'order.stop': 'STOP',
  'order.dead_slow': 'D.SLOW',
  'order.slow': 'SLOW',
  'order.half': 'HALF',
  'order.full': 'FULL',

  'pause.title': 'Duraklatıldı',
  'pause.resume': 'Devam et',
  'pause.restart': 'Yeniden başla',
  'pause.calibrate': 'Kalibrasyon',
  'pause.levels': 'Bölümler',

  'result.success': 'Görev tamamlandı',
  'result.failed': 'Görev başarısız',
  'result.time': 'Süre',
  'result.par': 'Hedef süre',
  'result.gold': 'Altın süre',
  'result.collisions': 'Çarpışma',
  'result.hull': 'Gövde durumu',
  'result.retry': 'Tekrar dene',
  'result.next': 'Sonraki bölüm',
  'result.levels': 'Bölümler',
  'result.fail.grounding': 'Karaya oturdun: su derinliği teknenin su çekiminden az. Sığlıklardan ve kıyıdan uzak dur.',
  'result.fail.critical_damage': 'Gövde kritik hasar aldı. Engellere yüksek hızla çarpma.',
  'result.fail.timeout': 'Süre doldu.',

  'weather.clear': 'Açık',
  'weather.rain': 'Yağmurlu',
  'weather.fog': 'Sisli',
  'weather.strong_wind': 'Kuvvetli rüzgâr',
  'weather.rough_sea': 'Dalgalı deniz',
  'weather.storm': 'Fırtına',

  'hint.engine_lever': 'Alttaki makine telgrafından SLOW’a dokun: tekne yavaşça hızlanır.',
  'hint.tilt_to_steer': 'Telefonu sağa eğ → sancağa (sağa) döner. Sola eğ → iskeleye (sola).',
  'hint.avoid_rock': 'Ortadaki kayaya dikkat. Dümen tepkisi gecikmeli: erken dön.',
  'hint.buoys': 'Çıkışta yeşil şamandıra solunda, kırmızı sağında kalsın. Sağdaki sığlık tekneyi oturtur.',
  'hint.minimap': 'Büyük haritada kamera tekneyi izler. Sağ üstteki mini harita yolu gösterir.',
  'hint.shoal': 'Açık turkuaz bölgeler sığlıktır: derinlik etiketi teknenin su çekiminden azsa oturursun.',
  'hint.stopping_distance': 'Tekne hemen durmaz. Tam yoldan stop: yaklaşık 40 m.',
  'hint.current': 'Doğuya akıntı var: tekne yanlamasına sürüklenir. Mendirek ağzına batı tarafından yaklaş.',
  'hint.harbor_entrance': 'Kırmızı şamandıra solunda, yeşil sağında kalacak şekilde limana gir.',
  'hint.dock_slow': 'İskeleye D.SLOW ile, burnun kuzeye bakarken yanaş.',
} as const;

export type I18nKey = keyof typeof tr;

export function t(key: I18nKey | string): string {
  return (tr as Record<string, string>)[key] ?? key;
}
