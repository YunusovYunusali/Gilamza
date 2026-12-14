(() => {
  "use strict";

  const $ = (selector) => document.querySelector(selector);
  const loading = $("#adminLoading");
  const content = $("#adminContent");
  const errorPanel = $("#adminError");
  const errorText = $("#adminErrorText");
  let client = null;
  let credentials = null;

  function showAdminError(message) {
    loading.hidden = true;
    content.hidden = true;
    errorText.textContent = message;
    errorPanel.hidden = false;
  }

  async function checkAdminAccess() {
    const config = window.GILAM_SUPABASE_CONFIG || {};
    if (!config.url || !config.anonKey) {
      window.location.replace("login.html");
      return;
    }

    client = await window.gilamSupabaseClientReady;
    if (!client) throw new Error("Supabase ulanishi tayyor emas.");

    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError) throw sessionError;
    const user = sessionData.session && sessionData.session.user;
    if (!user) {
      window.location.replace("login.html");
      return;
    }

    const { data: staff, error } = await client
      .from("staff")
      .select("active, role, login_id")
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) throw error;
    if (!staff || staff.active !== true) {
      await client.auth.signOut();
      window.location.replace("login.html?reason=inactive");
      return;
    }
    if (staff.role !== "admin") {
      window.location.replace("index.html");
      return;
    }

    $("#adminIdentity").textContent = staff.login_id || user.email || "Admin";
    loading.hidden = true;
    errorPanel.hidden = true;
    content.hidden = false;
  }

  function showHelperMessage(text) {
    const message = $("#helperMessage");
    message.textContent = text;
    message.hidden = false;
  }

  async function readFunctionError(error) {
    if (error.context && typeof error.context.json === "function") {
      try {
        const response = await error.context.clone().json();
        if (typeof response.error === "string") return response.error;
      } catch {
        return "Yordamchi hisobini yaratib bo'lmadi. Edge Function sozlamasini tekshiring.";
      }
    }
    return "Yordamchi hisobini yaratib bo'lmadi. Edge Function sozlamasini tekshiring.";
  }

  $("#openHelperForm").addEventListener("click", () => {
    $("#openHelperForm").hidden = true;
    $("#helperForm").hidden = false;
    $("#helperId").focus();
  });

  $("#cancelHelper").addEventListener("click", () => {
    $("#helperForm").reset();
    $("#helperForm").hidden = true;
    $("#helperMessage").hidden = true;
    $("#openHelperForm").hidden = false;
  });

  $("#helperForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!client) return;
    const id = $("#helperId").value.trim();
    const password = $("#helperPassword").value;
    if (password !== $("#helperPasswordConfirm").value) {
      showHelperMessage("Kiritilgan parollar bir xil emas.");
      return;
    }

    const submit = $("#createHelper");
    submit.disabled = true;
    submit.textContent = "Hisob yaratilmoqda...";
    $("#helperMessage").hidden = true;
    try {
      const { data, error } = await client.functions.invoke("create-helper", {
        body: { id, password }
      });
      if (error) throw new Error(await readFunctionError(error));
      if (!data || data.id !== id) throw new Error("Server yordamchi ID'sini tasdiqlamadi.");

      credentials = { id, password };
      $("#createdHelperId").textContent = id;
      $("#createdHelperPassword").textContent = password;
      $("#helperForm").reset();
      $("#helperForm").hidden = true;
      $("#helperCreated").hidden = false;
      $("#copyMessage").textContent = "";
    } catch (error) {
      console.error("Yordamchi hisobini yaratib bo'lmadi:", error);
      showHelperMessage(error.message || "Yordamchi hisobini yaratib bo'lmadi.");
    } finally {
      submit.disabled = false;
      submit.textContent = "Hisob yaratish";
    }
  });

  $("#copyCredentials").addEventListener("click", async () => {
    if (!credentials) return;
    try {
      await navigator.clipboard.writeText(`ID: ${credentials.id}\nParol: ${credentials.password}`);
      $("#copyMessage").textContent = "ID va parol nusxalandi.";
    } catch (error) {
      console.error("Hisob ma'lumotlarini nusxalab bo'lmadi:", error);
      $("#copyMessage").textContent = "Nusxalash amalga oshmadi. ID va parolni qo'lda belgilang.";
    }
  });

  $("#addAnotherHelper").addEventListener("click", () => {
    credentials = null;
    $("#createdHelperId").textContent = "";
    $("#createdHelperPassword").textContent = "";
    $("#helperCreated").hidden = true;
    $("#openHelperForm").hidden = false;
  });

  $("#adminSignOut").addEventListener("click", async () => {
    if (!client) return;
    const button = $("#adminSignOut");
    button.disabled = true;
    try {
      const { error } = await client.auth.signOut();
      if (error) throw error;
      window.location.replace("login.html");
    } catch (error) {
      console.error("Admin hisobidan chiqib bo'lmadi:", error);
      showAdminError("Hisobdan chiqib bo'lmadi. Qayta urinib ko'ring.");
      button.disabled = false;
    }
  });

  $("#retryAdmin").addEventListener("click", () => window.location.reload());
  checkAdminAccess().catch((error) => {
    console.error("Admin panel huquqini tekshirishda xatolik:", error);
    showAdminError("Hisobni tekshirib bo'lmadi. Supabase va RLS sozlamalarini tekshiring.");
  });
})();
