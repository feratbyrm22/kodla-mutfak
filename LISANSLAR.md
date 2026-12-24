# Lisans listesi

Kontrol tarihi: 2026-12-24. Pakette hazır 3B model, yazı tipi, ses ya da şantiye fotoğrafı yok.

## Dokular (`dokular/`)

Hepsi [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/): ticari işte de kullanılabilir, değiştirilip yeniden dağıtılabilir, isim vermek zorunlu değil. Adında `uyarlama` geçen dosyalar bu mutfak için değiştirildi.

| Dosya | Asıl kaynak | Yapan | Kaynak nasıl doğrulandı |
| --- | --- | --- | --- |
| `white_plaster_02_nor_gl_2k.jpg`, `white_plaster_02_rough_2k.jpg` | [Poly Haven, White Plaster 02](https://polyhaven.com/a/white_plaster_02) | Rob Tuytel | MD5 özeti Poly Haven listesiyle aynı |
| `herringbone_parquet_diff_2k.jpg`, `herringbone_parquet_nor_gl_2k.jpg`, `herringbone_parquet_ao_2k.jpg` | [Poly Haven, Herringbone Parquet](https://polyhaven.com/a/herringbone_parquet) | Jenelle van Heerden, Sergej Majboroda | MD5 özeti Poly Haven listesiyle aynı |
| `herringbone_parquet_rough_uyarlama.jpg` | Aynı dokunun pürüzlülük haritası, tonu değiştirildi | aynı | Asıl dosyanın MD5 özeti aynı, uyarlama asıl dosyayla 0,99 benzer |
| `oak_veneer_01_diff_uyarlama.jpg`, `oak_veneer_01_nor_gl_uyarlama.jpg`, `oak_veneer_01_rough_uyarlama.jpg` | [Poly Haven, Oak Veneer 01](https://polyhaven.com/a/oak_veneer_01), rengi bal meşesine çekildi | Jenelle van Heerden | Asıl dosyaların MD5 özeti Poly Haven listesiyle aynı |
| `Travertine009_Color_uyarlama.jpg`, `Travertine009_NormalGL_uyarlama.jpg`, `Travertine009_Roughness_uyarlama.jpg` | [ambientCG, Travertine 009](https://ambientcg.com/a/Travertine009), rengi değiştirildi, kodla üretilen küçük gözenekler eklendi | ambientCG | Dosya adı ve proje kaydı. ambientCG dosya özeti yayınlamadığı için birebir karşılaştırma yapılamadı |
| `dreifaltigkeitsberg_2k.exr` | [Poly Haven, Dreifaltigkeitsberg](https://polyhaven.com/a/dreifaltigkeitsberg), 4K'dan 2K'ya küçültüldü | Andreas Mischok | Asıl dosyanın MD5 özeti Poly Haven listesiyle aynı |
| `firca_celik_nor.jpg`, `firca_celik_rough.jpg` | Bu mutfak için kodla üretildi, fotoğraf içermez | – | Üreten betik okundu |

`blender/limon.png` de kodla çizildi. `gorsel/` içindeki resimler bu mutfağın kendi kareleridir.

Kaynak sitelerin lisans sayfaları: [polyhaven.com/license](https://polyhaven.com/license), [docs.ambientcg.com/license](https://docs.ambientcg.com/license/).

## Kütüphaneler (`kutuphane/`)

Yalnız sayfaların kullandığı dosyalar kondu. Lisans metinleri yanlarında duruyor, silme.

| Klasör | Ne | Lisans |
| --- | --- | --- |
| `three/` | [three.js](https://github.com/mrdoob/three.js) 0.170.0 | MIT, `three/LICENSE`. İçindeki fflate MIT. EXR okuyucu (Syoyo Fujita, Industrial Light & Magic) BSD 3-Clause, metni `EXRLoader.js` dosyasının başında |
| `mutracer/` | [MuTracer](https://github.com/pissang/mutracer) 0.4.0, ışık izleyici (Yi Shen) | MIT, `mutracer/LICENSE`. İçindeki üçüncü taraf parçalar MIT, Apache 2.0 ve BSD 3-Clause: `THIRD_PARTY_NOTICES.md` ve `LICENSES/`. Oradaki OpenUSD (TOST 1.0) metni masaüstü eklentisine ait, o kod pakette yok |
| `mutracer/oidn/weights/` | Intel Open Image Denoise ağırlıkları | Apache 2.0, `LICENSE.txt` |
| `mutracer/lib/tinybvh/` | TinyBVH (Jacco Bikker) | MIT, `LICENSE` |
| `oidn-webgpu/` | [oidn-webgpu](https://www.npmjs.com/package/oidn-webgpu) 0.6.2 | MIT, `oidn-webgpu/LICENSE` |

MuTracer'da iki dosya değiştirildi, yerleri `CHANGED` diye işaretli:

- `lib/renderer/lightSampling.js`: sahne santimetre olduğu için güneş ve ince lambalar daha sık örnekleniyor. Parlaklık değişmez, görüntü daha az kumlu çıkar.
- `lib/renderer/TileRender.js`: hesap küçük parçayla başlıyor, tümleşik ekran kartı yarıda bırakmasın diye.

Ayrıca kütüphane dosyalarının sonundaki `sourceMappingURL` satırları çıkarıldı, çünkü harita dosyaları pakette yok. Geri kalan her dosya aslıyla karşılaştırıldı, aynı.
