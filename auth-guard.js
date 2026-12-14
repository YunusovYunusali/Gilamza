(() => {
  "use strict";

  const config = window.GILAM_SUPABASE_CONFIG || {};
  const message = document.querySelector("#authGateMessage");
  const retry = document.querySelector("#authGateRetry");

  function redirectToLogin(reason) {
    const destination = reason ? `login.html?reason=${encodeURIComponent(reason)}` : "login.html";
    window.location.replace(destination);
  }

  function showError(text) {
    message.textContent = text;
    retry.hidden = false;
    document.body.classList.add("auth-failed");
  }

  async function checkAccess() {
    if (!config.url || !config.anonKey) {
      redirectToLogin();
      return;
    }

    const client = await window.gilamSupabaseClientReady;
    if (!client) {
      redirectToLogin();
      return;
    }

    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError) throw sessionError;
    const user = sessionData.session && sessionData.session.user;
    if (!user) {
      redirectToLogin();
      return;
    }

    const { data: staff, error: staffError } = await client
      .from("staff")
      .select("active")
      .eq("user_id", user.id)
      .maybeSingle();
    if (staffError) throw staffError;
    if (!staff || staff.active !== true) {
      await client.auth.signOut();
      redirectToLogin("inactive");
      return;
    }

    document.body.classList.remove("auth-checking", "auth-failed");
    document.querySelector("#authGate").hidden = true;
  }

  retry.addEventListener("click", () => window.location.reload());
  checkAccess().catch((error) => {
    console.error("Foydalanuvchi kirish huquqini tekshirib bo'lmadi:", error);
    showError("Hisobni tekshirib bo'lmadi. Internet va Supabase sozlamalarini tekshirib, qayta urinib ko'ring.");
  });
})();
