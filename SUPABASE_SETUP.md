# Do'konlar va sotuvchilarni sozlash

Supabase Free rejasi orqali do'kon egasining ro'yxatdan o'tishi, har bir do'konning alohida katalogi va yordamchi sotuvchilar boshqariladi. SMS ishlatilmaydi. Yordamchi hisobini Edge Function yaratadi; Free rejaning kvota va foydalanish cheklovlari bor, billing yoqish shart emas.

## 1. Supabase loyihasi va jadvallar

1. [Supabase Dashboard](https://supabase.com/dashboard) orqali loyiha yarating va **Free** rejani tanlang.
2. Yangi loyiha bo'lsa, **SQL Editor → New query**'da `supabase.sql` faylini to'liq ishga tushiring.
3. Mavjud, avvaldan ishlatilayotgan loyiha bo'lsa, `supabase.sql`ni qayta ishga tushirmang. Uning o'rniga `supabase-admin-migration.sql` faylini ishga tushiring. U mavjud gilamlarni va sotuvchilarni bitta eski do'konga biriktirib, yangi do'konlar uchun alohida katalog yaratadi.
4. **Storage → New bucket** orqali bucket yarating:
   - Nomi: `rug-images`
   - **Public bucket**: yoqilgan
   - Ruxsat etilgan MIME turlari: `image/jpeg`, `image/png`, `image/webp`
   - Fayl hajmi limiti: 8 MB

Gilam rasmlari public URL bilan ko'rsatiladi. Katalog yozuvlari va ilovada ko'rinadigan gilamlar esa foydalanuvchining do'koni bo'yicha ajratiladi.

## 2. Ilovani Supabase'ga ulash

1. **Project Settings → API** bo'limidan **Project URL** va `sb_publishable_...` ko'rinishidagi **Publishable key**'ni oling. Eski loyiha bo'lsa, `anon` public key ishlaydi.
2. `supabase-config.js` faylida shu qiymatlarni kiriting:

   ```js
   window.GILAM_SUPABASE_CONFIG = {
     url: "https://PROJECT_REF.supabase.co",
     anonKey: "sb_publishable_KEY"
   };
   ```

`service_role` yoki `sb_secret_...` kalitlarini frontend'ga kiritmang. Publishable/anon key brauzerda ko'rinishi mumkin; do'konlarni RLS qoidalari ajratadi.

## 3. Do'kon egasi sifatida ro'yxatdan o'tish

1. Ilovani HTTPS yoki `localhost` orqali oching va kirish sahifasidagi **Ro'yxatdan o'tish** tugmasini bosing.
2. Do'kon nomi, email va parolni kiriting. Email tasdiqlash yoqilgan bo'lsa, xatdagi havolani ochib, keyin email/parol bilan kiring.
3. Ro'yxatdan o'tgan har bir egaga alohida do'kon va bo'sh katalog avtomatik yaratiladi. Bu do'kondagi gilam va yordamchilar boshqa do'konlarga ko'rinmaydi.

Email tasdiqlash havolasi uchun Supabase **Authentication → URL Configuration → Redirect URLs** ro'yxatiga saytingizdagi `login.html` manzilini qo'shing. Supabase email tasdiqlash sozlamalarini ham tekshiring.

### Oldin Supabase'da hisob yaratgan bo'lsangiz

Mavjud hisob bilan qayta ro'yxatdan o'tmang. Migrationdan keyin **Authentication → Users** bo'limidan hisobingiz UID'sini olib, quyidagi SQL'da `OWNER_UID_BU_YERGA` o'rniga qo'yib ishga tushiring. Bu hisobni eski katalogga ega do'kon egasi qiladi:

```sql
insert into public.staff (user_id, store_id, active, role)
select 'OWNER_UID_BU_YERGA', id, true, 'admin'
from public.stores
where owner_user_id is null
order by created_at
limit 1
on conflict (user_id)
do update set active = true, role = 'admin';

update public.stores
set owner_user_id = 'OWNER_UID_BU_YERGA'
where id = (
  select store_id
  from public.staff
  where user_id = 'OWNER_UID_BU_YERGA'
);
```

## 4. Yordamchi qo'shish

Admin sifatida ilovaga kiring. Katalog panelida **Sozlamalar → Yordamchi qo'shish** orqali aynan 5 ta raqamdan iborat ID va parol belgilang. ID boshqa do'konda ishlatilgan bo'lsa, boshqa raqam tanlang. Yordamchiga ID/parolni bering; u kirish sahifasida shu ID bilan kirib, faqat sizning do'kon katalogingizni ko'radi.

Yordamchi hisobini yaratish uchun Edge Function'ni bir marta deploy qiling:

1. Supabase Dashboard → **Edge Functions → Deploy a new function → Via Editor**.
2. Funksiya nomini `create-helper` deb kiriting.
3. `supabase/functions/create-helper/index.ts` faylining to'liq matnini joylang va deploy qiling. **Verify JWT** yoqilgan bo'lsin.
4. Supabase `SUPABASE_URL` va server secret'ni Edge Function'ga beradi. Secret key'ni frontend'ga qo'shmang.

Yordamchilar parolni unutsa, do'kon egasi bilan bog'lansin. Har bir yordamchiga alohida parol bering.

## 5. Tekshirish

1. Ikki alohida do'kon egasi email bilan ro'yxatdan o'tsin.
2. Har bir egasi o'z **Sozlamalar** bo'limida 5 xonali ID/parol bilan yordamchi yaratsin.
3. Har bir yordamchi o'z ID'si bilan kirganda faqat o'z do'konining katalogi ko'rinishini tekshiring.
4. Bir do'konda gilam qo'shib, ikkinchi do'konda u ko'rinmasligini tekshiring.

Firebase Hosting'dan faqat statik hosting sifatida foydalanish mumkin; Firebase Functions yoki billing talab qilinmaydi.
