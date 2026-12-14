(() => {
  "use strict";

  const config = window.GILAM_SUPABASE_CONFIG || {};
  const configured = typeof config.url === "string" && config.url.trim()
    && typeof config.anonKey === "string" && config.anonKey.trim();

  function loadClient() {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
      script.onload = resolve;
      script.onerror = () => reject(new Error("Supabase kutubxonasi yuklanmadi."));
      document.head.append(script);
    }).then(() => {
      if (!window.supabase || typeof window.supabase.createClient !== "function") {
        throw new Error("Supabase JavaScript kutubxonasi noto'g'ri yuklandi.");
      }
      return window.supabase.createClient(config.url, config.anonKey);
    });
  }

  window.gilamSupabaseClientReady = configured ? loadClient() : Promise.resolve(null);
})();
