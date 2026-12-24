# Kodla mutfak

Instagram'daki "Bunu fotoğraf sanıyorlar, aslında kod" reelindeki mutfağın kodu ve promptu.

| Son görüntü | Lavabo | 369 parça |
| --- | --- | --- |
| ![Mutfağın son görüntüsü](gorsel/genis.jpg) | ![Lavabonun yakın planı](gorsel/lavabo.jpg) | ![Ölçülü parçalar](gorsel/parcalar.jpg) |

369 parçanın ölçüsü tek bir dosyada duruyor (`plan/mutfak.json`), Three.js onları tarayıcıda mutfağa çeviriyor. Hazır 3B model kullanılmadı: evye, çamaşır makinesi ve tezgâhtaki eşyalar da kodla çiziliyor. Son görüntüyü Blender hesaplıyor.

**Kendi mutfağında denemek istersen: [PROMPT.md](PROMPT.md).** Kopyalayıp yapay zekâya verebileceğin metinler orada.

## Videoda ne kullanıldı

| Videoda | Ne |
| --- | --- |
| Giriş, 25. saniyedeki yakın planlar, 34. saniyeden sonrası | Blender Cycles (`blender/`) |
| Baştaki şantiye fotoğrafları | Gerçek fotoğraf, başka şantiyelerden. Bu mutfağın öncesi değil, pakette yok |
| Röleve çizimi | Ölçülerden kodla çizilen kroki (pakette yok) |
| 369 parça, renk seçimi, odaya giriş | Three.js, `plan/mutfak.json` |
| Kumlu gece görüntüsü, çamaşır makinesi, ışık patlaması ("ilk hal") | Three.js sahnesi, MuTracer ışık izleme (`foto.html` aynı yöntemle çalışır) |

Kodu yapay zekâ yazdı: ilk modeli OpenAI Codex kurdu, sonra Claude ile geliştirildi, Blender betiklerini Claude yazdı. Ölçüler çizimden, renk ve doku kararları iç mimardan.

## Aç

[Node.js](https://nodejs.org) 18 ya da üstü kurulu olsun. Bu klasörde şunu yaz, sonra çıkan adresi aç:

```
node sunucu.mjs
```

Başka kurulum gerekmez, internet olmadan da çalışır. Sayfada dört düğme var:

- **İçeriden:** mutfağın içinde gez.
- **Maket:** tavan ve ön duvar kalkar, dışarıdan bak.
- **Parçalar:** plandaki ham kutular. Birine tıkla, ölçüsünü ve `box("ALT_1_alt", …)` satırını gör. Reelde ekrandan akan satırlar bunlar; ayrı bir kod dosyası değil, `plan/mutfak.json` içindeki kayıtların yazılı hâli.
- **Foto çek:** İçeriden'de baktığın açıyı gerçek ışıkla hesaplar (ışık izleme). Maket ya da Parçalar'dan basarsan reeldeki geniş açıyı çeker. AMD Vega 8'de 480 × 853 piksel yaklaşık 4 dakika sürdü. Hızlı deneme için `http://localhost:8000/foto.html?gen=300&ornek=8` adresini aç.

## Blender'da son görüntü

[Blender](https://www.blender.org) 5.3 ile denendi. Ekran kartı gerekmez, işlemciyle hesaplar.

1. Sunucu açıkken `http://localhost:8000/glb.html` adresine git, `mutfak.glb` dosyasını indir (yaklaşık 110 MB) ve `blender` klasörüne koy.
2. Bu klasörde şunu yaz:

```
blender -b -P blender/mutfak_render.py -- genis 540 24
```

Görüntü `blender/kare_genis.png` olarak çıkar. `genis` kamera, `540` genişlik, `24` örnek sayısıdır. Videodaki kareler 72 örnekle, daha büyük boyda hesaplandı. Öbür kameralar: `evye` (lavabo yakın plan), `02` (lavabo ve pencere), `01`, `03`, `cm` (çamaşır makinesi).

Windows `blender` komutunu tanımazsa yerine programın tam yolunu tırnak içinde yaz, örneğin `"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"`.

- `mutfak_render.py`: ışık, kamera, renk ayarı.
- `yasam.py`: görüntüyü fotoğrafa yaklaştıran kusurlar: kahve halkası, su damlası, kırıntı, buruşuk bez, sünger, kesik limon.
- `isiklar.txt`: Three.js sahnesinden alınan ışıkların yeri ve gücü.

## Kendi planın

1. `plan/ornek.json` dosyasını `plan/benim.json` adıyla kopyala. İçinde 37 parçalık, uydurma küçük bir mutfak var.
2. Parçaları kendi ölçülerinle değiştir.
3. Sunucu açıkken `http://localhost:8000/?plan=plan/benim.json` adresine git. Dosyada hata varsa sayfa hangi parçada ya da satırda olduğunu söyler.

Her parça bir satır:

```json
{"t":"box","name":"ALT_1_kapak","b":[0.2,182,10.2,79.8,183.8,85.8],"tag":"ALT_DOLAP"}
{"t":"cyl","name":"Goz_1","p":[25,200,90.8],"r":8,"h":0.6,"tag":"CIHAZ"}
```

Birim santimetre. x sağa, y karşı duvara, z yukarı gider. `b` kutunun iki karşı köşesidir: `[x0,y0,z0, x1,y1,z1]`, küçük olan önce yazılır. Silindirde `p` tabanın ortası, `r` yarıçap, `h` boydur.

| `tag` | Hangi parça | Görünüşü |
| --- | --- | --- |
| `DUVAR` | duvar, parapet, lento, doğrama | sıva |
| `ZEMIN_KARO` | zemin | balıksırtı parke |
| `TAVAN_GIZLENEBILIR` | tavan ve önü kapatan duvarlar | Maket'te gizlenir |
| `ALT_DOLAP` | alt dolaplar, baza | adaçayı yeşili |
| `UST_DOLAP` | üst dolaplar | meşe |
| `TEZGAH`, `KARO` | tezgâh, tezgâh arası | traverten |
| `CIHAZ` | cihaz, evye, batarya | çelik |

Parçanın adı da işe yarar: içinde `kulp`, `Batarya` ya da `Goz_` geçen siyah, `Dograma` geçen meşe, `Baza` geçen koyu olur. Malzemeyi kendin seçmek için satıra `"malzeme":"oak"` ekle. Seçenekler: `wall`, `floor`, `lower` (yeşil), `oak`, `stone`, `steel`, `upper` (beyaz), `dark` (siyah), `enamel` (siyah cam), `pane` (cam).

PDF ya da DWG planı bu listeye çeviren bir araç pakette yok. Listeyi elle yazabilir ya da [PROMPT.md](PROMPT.md) içindeki 1. metni planınla ve `plan/ornek.json` ile birlikte bir yapay zekâ modeline verebilirsin.

Çıkan ölçüleri plana bakarak kontrol et.

## Bilinen eksikler

- Kendi planında yalnız düz kutu ve silindir var. Eğik duvar ya da yuvarlak köşe yazılamıyor.
- İçeriden gezme, foto, Blender ışıkları ve elle modellenen parçalar (`src/detay_mutfak.js`) yalnız reeldeki mutfağa göre kurulu. Kendi planında Maket ve Parçalar açılır.
- İçeriden görünümündeki ışık yaklaşıktır, gerçek ışık Foto'da ve Blender'dadır.
- Foto sayfası WebGPU ister (güncel Chrome ya da Edge). WebGPU yoksa uyarı verir, öbür görünümler yine açılır.
- Foto sayfası Blender karesiyle birebir aynı görünmez. Reelin son hali Blender karesidir.
- Paketteki gökyüzü 2K, videodaki 4K idi. Pencere manzarası biraz daha yumuşak çıkar.
- Çaydanlık, tencere, bitki gibi eşyalar temsilîdir, ölçülü olan 369 parçadır.
- Ölçüler görselleştirme içindir, imalatta kullanma.
- Sayfalar Windows 11'de güncel Chrome ve Edge ile, AMD Vega 8 ekran kartında denendi. Blender betiği Linux'ta, Blender 5.3.1'in Python paketiyle denendi. Telefonda, Mac'te, Firefox ve Safari'de denenmedi.

## Pakete konmayanlar

| Dosya | Neden yok | Yerine ne konur |
| --- | --- | --- |
| `dreifaltigkeitsberg_4k.exr` (gökyüzü, 85 MB) | Depo için ağır, küçültülmüş 2K sürümü pakette | Pencere manzarası daha keskin olsun istersen [Poly Haven](https://polyhaven.com/a/dreifaltigkeitsberg)'dan 4K EXR'yi indir, `dokular/dreifaltigkeitsberg_2k.exr` adıyla değiştir |
| `Marble002_1K_*`, `metal_plate_*_1k`, `european_walnut_veneer_04_*` | İlk denemelerin dokuları. Dosya bazında kaynak kaydı yok, son görünümde de kullanılmıyor | Bir şey koymak gerekmez. Yerlerinde traverten, kodla üretilen fırçalı çelik ve düz renk var |
| `white_plaster_02` 1K kopyası (sıva) | Yerine kaynağı doğrulanan 2K sürümü kondu | Bir şey koymak gerekmez |
| Uygulama paftası, rölöve, şantiye fotoğrafları | Proje belgesi, paylaşılmıyor | Kendi planın |
| Reelin kurgu, ses, müzik ve yazı tipi dosyaları, film motoru (`pdoom/`) | Mutfağın çalışması için gerekmiyor. Film motoru başkasının kodu, kendi lisansı var | Bir şey koymak gerekmez |
| `mutfak.glb` (110 MB) | GitHub'ın dosya sınırını aşıyor | `glb.html` sayfasından iki tıkla çıkar |

## Lisans

Dokular CC0, kütüphaneler MIT, Apache 2.0 ve BSD 3-Clause. Dosya dosya liste: [LISANSLAR.md](LISANSLAR.md).

Bu mutfağın kendi kodu ve ölçü dosyaları: MIT, bkz. [LICENSE](LICENSE). Kullanabilir, değiştirebilir, paylaşabilirsin; lisans notunu silme.

Mutfak ve reel: Instagram [@icmimar.ferhat](https://www.instagram.com/icmimar.ferhat/)
