# Prompt

İki bölüm var. Birincisi senin kullanman için. İkincisi bu mutfakta yapay zekâya gerçekten verilen görevlerden alıntılar.

## 1. Kopyala, kendi mutfağında kullan

Bu dört metin bu işten derlendi; videodaki iş tek bir promptla değil, adım adım çıktı. Bilgisayarındaki dosyaları açıp komut çalıştırabilen bir yapay zekâ aracı gerekir (Claude Code, Codex gibi). Önce bu repoyu indir, aracı o klasörde aç, planını da klasöre koy.

### Adım 1: Plandan ölçü listesi

```
Ekteki plan ve kesitlerdeki ölçüleri santimetreye çevir ve plan/benim.json dosyasına yaz.

- Biçim ve "tag" adları plan/ornek.json ile aynı olsun.
- Her duvar, dolap gövdesi, kapak, kulp, tezgâh, doğrama ve cihaz ayrı bir parça olsun.
- Sol ön köşe 0,0,0. x sağa, y karşı duvara, z yukarı.
- Çizimde yazmayan ölçüyü uydurma. Eksikleri ayrı bir liste yap ve bana sor.
- Bitince kontrol et: odanın eni ve boyu çizimdekiyle aynı mı, birbirinin içine giren parça var mı?
```

### Adım 2: Ölçülerden 3B mutfak

```
plan/benim.json dosyasındaki mutfağı Three.js ile kur. README.md ve src/ klasörünü önce oku, aynı yapıyı kullan.

- Ölçü ve yer yalnız JSON'dan gelsin. Hiçbir parçayı taşıma, yenisini uydurma.
- Ayrıntı ekleyebilirsin (kulp, süpürgelik payı, musluk, evye çukuru, cam) ama o parçanın kutusunun içinde kalsın.
- Renk ve doku: alt dolap [adaçayı yeşili mat], üst dolap [meşe], tezgâh [traverten], zemin [balıksırtı parke]. Dokunun boyu gerçek ölçüsünde olsun.
- Hiçbir şey havada durmasın, iç içe geçmesin.
- Tarayıcıda aç, içeriden ve dışarıdan ekran görüntüsü al, kendin bak, gördüğün hatayı düzelt, sonra bana göster.
```

### Adım 3: Fotoğraf gibi görüntü

```
Aynı sahneyi Blender Cycles ile hesapla. blender/mutfak_render.py ve blender/yasam.py dosyalarını örnek al, kamera ve ışık yerlerini benim odama göre yeniden yaz.

- Işık gerçek kaynaklardan gelsin: pencereden gökyüzü ve güneş, tavan lambası, dolap altı ışığı.
- Kamera göz hizasında dursun, dikey çizgiler dik kalsın.
- Yüzeyler kusursuz olmasın: hafif leke, su izi, köşelerde yumuşak gölge, tezgâhta birkaç gündelik eşya. Doku tekrarı belli olmasın.
- Önce 270 piksel küçük bir deneme çıkar ve bana göster. Ben onaylamadan büyük boyu başlatma.
```

### Adım 4: Düzeltme

Neyin yanlış olduğunu tek tek söyle. Bu mutfakta işe yarayanlar:

```
Çamaşır makinesinin içi simsiyah çıkmış. Tamburu, içindeki çamaşırı ve camı modelle, içeriye küçük bir ışık koy.
```
```
Beyazlar patlamış. Odayı karartmadan beyazları kreme çek, güneşin düştüğü yerde doku görünsün.
```
```
Çelik yeşile çalıyor. Dışarıdaki çimen rengi içeriyi boyamasın, çelik nötr gri olsun.
```

## 2. Bu mutfakta gerçekten verilen görevler

Aşağıdakiler proje klasöründeki görev dosyalarından alındı, İngilizce yazılmıştı. Bilgisayar yolları ve videoyla ilgisiz satırlar çıkarıldı, çıkarılan yer `[...]` ile gösterildi. İlk sürümün dolap ve taş renkleri videodakinden farklıydı, sonradan değişti.

Çizimden 369 parçalık listeye geçilirken verilen ilk komut kayıtlarda bulunamadı. O yüzden 1. adımdaki metin aslı değil, derlemedir.

**İlk görev, 20 Aralık 2026 (Codex)**

> You are building a high-quality three.js model of a REAL kitchen from measured geometry [...]
>
> 369 parts, each `{t:"box", name, b:[x0,y0,z0,x1,y1,z1] in cm, mat, tag, mod}`. This is the truth for sizes and positions. Do not invent or move elements; you may ADD detail (handles, plinth recess, tap, sink bowl, window frame/glass, hob, small props) that sits inside or on these boxes.
>
> Every object has contact shadow; nothing floats or clips.
>
> [...] look at them yourself, fix, then render 1080x1920 finals. [...] Do not claim something works without having rendered it.

**Fotoğrafa yaklaştırma**

> Goal: the kitchen must look like a real interior photo, not a game render. Keep geometry, framing, timing and camera motion of all 5 clips unchanged.
>
> Load an HDRI [...] rotated so its bright sky faces the window. [...] plus a sun `DirectionalLight` matched to the sky's sun direction casting a soft sun patch on worktop and floor.

**Yeşile kaçan çelik**

> Green colour cast: sink bowl, fridge/tall unit and some surfaces turn olive green (green ground/trees in the HDRI). [...] Stainless sink and appliances must read neutral grey/steel, the tall unit as its intended colour.

**Işık izleme denemesi (MuTracer)**

> Keep the browser/page/engine alive and keep calling refine() on the SAME frame to accumulate samples.

**Beyazların düzeltilmesi (iç mimarın kendi cümlesi, betikteki nottan)**

> beyaz çok parlamış, krem olsun
