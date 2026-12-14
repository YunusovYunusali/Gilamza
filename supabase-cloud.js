(() => {
  "use strict";

  const config = window.GILAM_SUPABASE_CONFIG || {};
  const configured = typeof config.url === "string" && config.url.trim()
    && typeof config.anonKey === "string" && config.anonKey.trim();
  const app = window.gilamApp;
  const bucket = "rug-images";

  if (!configured) {
    if (app) app.onCloudUnavailable();
    return;
  }

  function mapRug(row) {
    return {
      id: row.id,
      name: row.name,
      size: row.size,
      price: Number(row.price),
      style: row.style,
      shape: row.shape,
      image: row.image_url,
      createdBy: row.created_by,
      createdAt: row.created_at
    };
  }

  async function connect() {
    const client = await window.gilamSupabaseClientReady;
    if (!client) throw new Error("Supabase sozlamalari kiritilmagan.");
    let activeUserId = null;
    let activeStoreId = null;
    let generation = 0;
    let catalogChannel = null;

    async function loadCatalog(currentGeneration) {
      const { data, error } = await client
        .from("rugs")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      if (currentGeneration !== generation) return;
      app.onCloudCatalog(data.map(mapRug));
    }

    async function activateSession(session) {
      const currentGeneration = ++generation;
      activeUserId = null;
      activeStoreId = null;
      if (catalogChannel) {
        await client.removeChannel(catalogChannel);
        catalogChannel = null;
      }

      const user = session && session.user;
      if (!user) {
        app.onCloudState({ user: null });
        return;
      }

      let { data: staff, error } = await client
        .from("staff")
        .select("active, role, login_id, store_id")
        .eq("user_id", user.id)
        .maybeSingle();
      if (error && error.code === "42703") {
        const legacy = await client
          .from("staff")
          .select("active")
          .eq("user_id", user.id)
          .maybeSingle();
        staff = legacy.data && { ...legacy.data, role: "seller", login_id: null, store_id: null };
        error = legacy.error;
      }
      if (error) throw error;
      if (currentGeneration !== generation) return;
      if (!staff || staff.active !== true) {
        await client.auth.signOut();
        if (currentGeneration === generation) {
          app.onCloudError("Bu sotuvchi hisobiga katalog uchun ruxsat berilmagan.");
        }
        return;
      }

      activeUserId = user.id;
      activeStoreId = staff.store_id || null;
      app.onCloudState({
        user: {
          uid: user.id,
          email: staff.login_id || user.email || "Sotuvchi",
          role: staff.role || "seller"
        }
      });
      await loadCatalog(currentGeneration);
      if (currentGeneration !== generation) return;

      catalogChannel = client
        .channel(`rugs-${user.id}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "rugs" }, () => {
          loadCatalog(currentGeneration).catch((error) => {
            console.error("Supabase katalogini yangilashda xatolik:", error);
            app.onCloudError("Do'kon katalogini yangilab bo'lmadi.");
          });
        })
        .subscribe((status) => {
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            app.onCloudError("Katalogning jonli yangilanishi ulanmagan. Supabase Realtime sozlamasini tekshiring.");
          }
        });
    }

    const service = {
      async signOut() {
        const { error } = await client.auth.signOut();
        if (error) throw error;
      },
      async uploadImage(dataUrl, name) {
        if (!activeUserId) throw new Error("Sotuvchi hisobiga qayta kiring.");
        const response = await fetch(dataUrl);
        if (!response.ok) throw new Error("Gilam rasmini tayyorlab bo'lmadi.");
        const image = await response.blob();
        const extensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
        const extension = extensions[image.type];
        if (!extension || image.size > 8 * 1024 * 1024) {
          throw new Error("Faqat JPEG, PNG yoki WebP formatidagi, 8 MB gacha rasm qabul qilinadi.");
        }
        const safeName = String(name || "gilam").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 40);
        const pathPrefix = activeStoreId ? `${activeStoreId}/${activeUserId}` : activeUserId;
        const path = `${pathPrefix}/${Date.now()}-${Math.random().toString(36).slice(2)}-${safeName}.${extension}`;
        const { error } = await client.storage.from(bucket).upload(path, image, {
          contentType: image.type,
          cacheControl: "3600",
          upsert: false
        });
        if (error) throw error;
        const { data } = client.storage.from(bucket).getPublicUrl(path);
        if (!data || !data.publicUrl) throw new Error("Supabase rasm manzilini qaytarmadi.");
        return { url: data.publicUrl, path };
      },
      async saveRug(rug, imagePath) {
        if (!activeUserId) throw new Error("Sotuvchi hisobiga qayta kiring.");
        const rugData = {
          name: rug.name,
          size: rug.size,
          price: rug.price,
          style: rug.style,
          shape: rug.shape,
          image_url: rug.image,
          created_by: activeUserId
        };
        if (activeStoreId) rugData.store_id = activeStoreId;
        const { data, error } = await client
          .from("rugs")
          .insert(rugData)
          .select()
          .single();
        if (error) {
          if (imagePath) {
            const { error: cleanupError } = await client.storage.from(bucket).remove([imagePath]);
            if (cleanupError) console.error("Saqlanmagan gilam rasmini tozalab bo'lmadi:", cleanupError);
          }
          throw error;
        }
        return mapRug(data);
      }
    };

    app.onCloudReady(service);
    client.auth.onAuthStateChange((_event, session) => {
      Promise.resolve()
        .then(() => activateSession(session))
        .catch((error) => {
          console.error("Supabase sotuvchi sessiyasini tekshirishda xatolik:", error);
          app.onCloudError("Supabase hisobini tekshirib bo'lmadi.");
        });
    });
  }

  connect().catch((error) => {
    console.error("Supabase xizmatini ishga tushirib bo'lmadi:", error);
    if (app) app.onCloudError("Supabase URL, kalit yoki internet ulanishini tekshiring.");
  });
})();
