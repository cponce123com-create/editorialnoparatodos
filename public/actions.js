const uiActions = {
  resourceUsage: function () {
    return refreshResources(this);
  },
  deliveryLink: function () {
    return deliveryLink(this);
  },
  copyDelivery: async function () {
    const input = dlg.querySelector("input[readonly]");
    input.select();
    try {
      await navigator.clipboard.writeText(input.value);
      this.textContent = "Enlace copiado";
    } catch {
      this.textContent = "Copia el enlace seleccionado";
    }
  },
  historyPage: function () {
    return openReadingList("progress", Number(this.dataset.page || 1));
  },
  followingPage: function () {
    return openReadingList("follow", Number(this.dataset.page || 1));
  },
  readingWidth: function () {
    const on = localStorage.nptNarrow !== "yes";
    localStorage.nptNarrow = on ? "yes" : "no";
    setReading();
    this.setAttribute("aria-pressed", String(on));
  },
  firstLine: function () {
    return firstLine();
  },
  surprise: function () {
    surprise();
  },
  toggleTheme: function () {
    toggleTheme();
  },
  toggleRail: function () {
    const paused = this.parentElement.classList.toggle("paused");
    this.setAttribute(
      "aria-label",
      paused ? "Reanudar novedades" : "Pausar novedades",
    );
    this.textContent = paused ? "▶" : "Ⅱ";
  },
  focusReading: function () {
    toggleConcentration(this);
  },
  readingTop: function () {
    jumpToText($(".essay h1"));
  },
  findShelf: function () {
    searchShelf();
  },
  profilePage: function () {
    return searchProfile(Number(this.dataset.page));
  },
  findProfile: function () {
    searchProfile();
  },
  searchPage: function () {
    return filter(Number(this.dataset.page), false, true);
  },
  workPage: function () {
    filterWorks(Number(this.dataset.page));
    const first = $("#workRows [data-work-state]:not([hidden])");
    first.tabIndex = -1;
    first.focus();
    first.scrollIntoView({ block: "start" });
  },
  catalogLayout: function () {
    try {
      localStorage.setItem("catalogLayout", this.dataset.layout);
    } catch {}
    $("#results").classList.toggle("listView", this.dataset.layout === "list");
    for (const button of this.parentElement.children)
      button.setAttribute("aria-pressed", String(button === this));
  },
  "skip-content": function (event) {
    event.preventDefault();
    const main = document.getElementById("contenido");
    main?.focus();
    main?.scrollIntoView({ block: "start" });
  },
  aabdb74506dc1: function (event, args) {
    this.select();
  },
  a09563505f1ae: function (event, args) {
    navigator.clipboard
      .writeText(this.parentElement.previousElementSibling.value)
      .then(() => (this.textContent = "Copiado"));
  },
  abcf1e5bb8b98: function (event, args) {
    promote(args[0], args[1]);
  },
  a977d0802571c: function (event, args) {
    go("difusion/" + this.value);
  },
  aec70bf0a2ee5: function (event, args) {
    dashboardDays = Number(this.value);
    render();
  },
  a399380854b22: function (event, args) {
    document.getElementById("dayInfo").textContent = this.title;
  },
  aa51855fb3238: function (event, args) {
    promote(args[0]);
  },
  a7373707c71c2: function (event, args) {
    savePromotion(args[0]);
  },
  a74dcc2fe7ef2: function (event, args) {
    createCampaign(args[0]);
  },
  ab0c6370787fe: function (event, args) {
    draftAction("history");
  },
  af0bdf0639d2b: function (event, args) {
    draftAction("preview");
  },
  ae0efa64fb5a4: function (event, args) {
    draftAction("notes");
  },
  a7380d8063b1c: function (event, args) {
    newSeries(this.form);
  },
  a56f094d996dd: function (event, args) {
    navigator.clipboard
      .writeText(this.previousElementSibling.querySelector("input").value)
      .then(() => (this.textContent = "Copiado"));
  },
  ab6936f37b774: function (event, args) {
    saveAnnotation(args[0], { id: args[1], done: args[2] });
  },
  a9f4fe12e9214: function (event, args) {
    compileSeries(args[0]);
  },
  a59afdd43709a: function (event, args) {
    followSeries(args[0], args[1]);
  },
  a119e9188f382: function (event, args) {
    changeItem("status", args[0], !!this.value, this.value, false).catch(
      notify,
    );
  },
  a6c95d8253a98: function (event, args) {
    collectWork(args[0]);
  },
  a1ad531b5c63a: function (event, args) {
    setGoal();
  },
  a3c044e6b3688: function (event, args) {
    shareYear(args[0]);
  },
  a24fcf0687e66: function (event, args) {
    toggleShelf();
  },
  acb7bccbb0a6e: function (event, args) {
    navigator.clipboard
      .writeText(location.origin + ("/#lector/" + args[0]))
      .then(() => (this.textContent = "Copiado"));
  },
  adf8b83bd48d1: function (event, args) {
    changeItem("reader", args[0], args[1]);
  },
  a2a30496e26b6: function (event, args) {
    recommend(args[0]);
  },
  a4e6592d50e7a: function (event, args) {
    replyTo(args[0]);
  },
  a994f5d6d95b8: function (event, args) {
    replyTo("");
  },
  a6b40ab398829: function (event, args) {
    pressImport(this);
  },
  a9f4c0392695a: function (event, args) {
    newEdition();
  },
  a5545e0538d49: function (event, args) {
    document
      .querySelectorAll(".pressRow")
      .forEach(
        (row) =>
          (row.hidden = !!this.value && row.dataset.stage !== this.value),
      );
  },
  a5ee3729a9365: function (event, args) {
    recoverText(this);
  },
  ac9642287c0ff: function (event, args) {
    createCall();
  },
  ad153188f2b5e: function (event, args) {
    enterCall(args[0]);
  },
  a3bd886172f90: function (event, args) {
    viewEntry(args[0]);
  },
  a188c4cc69c1a: function (event, args) {
    if (this.id === "catalogOrder") this.dataset.chosen = "yes";
    filter();
  },
  af0f852c2508b: function (event, args) {
    queueSearch();
  },
  a622ed4facbff: function (event, args) {
    return surprise();
  },
  aa57ea39d1d7b: function (event, args) {
    moodFilter(this);
  },
  ad526c7a828b5: async function (event, args) {
    if (location.hash.startsWith("#catalogo/"))
      history.replaceState(null, "", "#catalogo");
    resetPage();
    await render();
    if ($("#q") && !location.hash) return filter();
  },
  a72adc47b9c8f: function (event, args) {
    navigator.clipboard
      .writeText(location.origin + ("/#enlaces/" + args[0]))
      .then(() => (this.textContent = "Enlace copiado"));
  },
  acf9a65b1da13: function (event, args) {
    jumpDesk(args[0]);
    return false;
  },
  a6e4d9849119c: function (event, args) {
    setTile(this);
  },
  a94b2408503a1: function (event, args) {
    frontEditor(this.value);
  },
  a65776db3067b: function (event, args) {
    frontPreview();
  },
  adb50738001a1: function (event, args) {
    refreshRate(this.form);
  },
  aefd0147ea332: function (event, args) {
    orderDialog(args[0], args[1]);
  },
  a996159a76ab9: function (event, args) {
    ledgerPage(-1);
  },
  a76e7632f745b: function (event, args) {
    ledgerPage(1);
  },
  testCloudImage: async function () {
    try {
      await api("cloud-test", { confirm: true });
      popup("Cloudinary recibió y eliminó la imagen de prueba.");
    } catch (err) {
      notify(err);
    }
  },
  a8e7a3cf2e399: function (event, args) {
    testLaunchMail();
  },
  a47d2c7b51eea: function (event, args) {
    editFolio(null, args[0]);
  },
  a5d325751d30e: function (event, args) {
    editFolio(args[0], args[1]);
  },
  abc4751cf3114: function (event, args) {
    navigator.clipboard
      .writeText(location.origin + "/" + location.hash)
      .then(() => (this.textContent = "Copiado ✓"));
  },
  a7e6e22581d79: function (event, args) {
    access();
  },
  ac2ddf4095bcc: function (event, args) {
    joinClub(args[0], args[1]);
  },
  a7507f7dbd0e0: function (event, args) {
    moderateClub(args[0], "approve");
  },
  aaabd0b9d3b96: function (event, args) {
    moderateClub(args[0], "remove");
  },
  a6f44d1b4ccf1: function (event, args) {
    movePick(this, -1);
  },
  a309ac686bca4: function (event, args) {
    movePick(this, 1);
  },
  aac2fbcc94cf0: function (event, args) {
    setReading("size", -2);
  },
  af34f3728d8ea: function (event, args) {
    setReading("size", 2);
  },
  a6cf62e199878: function (event, args) {
    setReading("font", this.value);
  },
  a4efbc5d34c8d: function (event, args) {
    setReading("line");
  },
  abfdf66ddff34: function (event, args) {
    setReading("theme");
  },
  aac6ea1c7d511: function (event, args) {
    storeReading(args[0], this);
  },
  abb8582837aae: function (event, args) {
    dlg.close();
  },
  adf3d3e71a888: function (event, args) {
    rotate(0);
  },
  a261e30aa993b: function (event, args) {
    rotate(+this.value);
  },
  a38114af71781: function (event, args) {
    rotate(angle === 180 ? 0 : angle === 90 ? 180 : 90);
  },
  ad201b1be2ec1: function (event, args) {
    requestMail(this.form);
  },
  a2d28606f2234: function (event, args) {
    navigator.clipboard
      .writeText(this.previousElementSibling.textContent)
      .then(() => (this.textContent = "Copiado ✓"));
  },
  a0b320e1466cf: function (event, args) {
    dlg.close();
    access();
  },
  a5da38a476728: function (event, args) {
    refreshLibrary();
  },
  ab079fbffe9c9: function (event, args) {
    logout();
  },
  af0f132d6425f: function (event, args) {
    chooseTopic(args[0]);
  },
  a7659c397da4a: function (event, args) {
    sendMyAlerts();
  },
  aa2d165ff2687: function (event, args) {
    alerts({ notify: args[0] });
  },
  a80bd8005fbef: function (event, args) {
    alerts({});
  },
  a4baa4430e324: function (event, args) {
    mfaAccess();
  },
  a654aac16e237: function (event, args) {
    linkGoogle();
  },
  ad9c4f4ef340b: function (event, args) {
    passwordForm();
  },
  a07c15a08ed7b: function (event, args) {
    newBackup();
  },
  aeba8db1b5e89: function (event, args) {
    importGuest();
  },
  a346398318240: function (event, args) {
    startGoogle();
  },
  a78bf75abd1eb: function (event, args) {
    register();
  },
  afd028cf7e457: function (event, args) {
    recover();
  },
  af047de59e0e4: function (event, args) {
    slide(-1);
  },
  a44f9ee2a0f03: function (event, args) {
    slide(1);
  },
  acb30ff93c8b3: function (event, args) {
    navigator.clipboard
      .writeText(args[0])
      .then(() => (this.textContent = "Copiado ✓"));
  },
  abd918239af80: function (event, args) {
    event.preventDefault();
  },
  ad38e52936c64: function (event, args) {
    purchase(this, args[0]);
  },
  aa1eba9f1d0ca: function (event, args) {
    leeGuide(args[0]);
  },
  a69d2f04d40db: function (event, args) {
    favorite(args[0]);
  },
  a799c318bda95: function (event, args) {
    vote(args[0], args[1]);
  },
  af2186fc6a955: function (event, args) {
    follow(args[0]);
  },
  abb51ef44cb88: function (event, args) {
    pageLimit += 10;
    refreshEntries(true);
  },
  ad9b0af7d55f4: function (event, args) {
    changeStream(args[0]);
  },
  abfe139eaee1a: function (event, args) {
    query = this.value;
    refreshEntries();
  },
  a35d607747117: function (event, args) {
    topic = this.value;
    refreshEntries();
  },
  a5ebaa132d88a: function (event, args) {
    zoom(this);
  },
  a46da1ea623a4: function (event, args) {
    changeItem("notes", args[0], false);
  },
  a32a293f0c9f1: function (event, args) {
    clap(this, args[0], args[1]);
  },
  aaf4c1f817002: function (event, args) {
    highlight(args[0]);
  },
  aee3197679258: function (event, args) {
    $("#discussion").scrollIntoView();
  },
  a63cce69ebac0: function (event, args) {
    step--;
    render();
    scrollTo(0, 0);
  },
  a7a23b000fef0: function (event, args) {
    step++;
    render();
    scrollTo(0, 0);
  },
  a6648d6976baf: function (event, args) {
    importBook(this);
  },
  a5997d8eb98a3: function (event, args) {
    formatSelection("## ", "");
  },
  acad482ca281e: function (event, args) {
    formatSelection("**", "**");
  },
  aff126d5b12c0: function (event, args) {
    formatSelection("*", "*");
  },
  aa1422dfdda79: function (event, args) {
    formatSelection("> ", "");
  },
  a2a0bf946002c: function (event, args) {
    previewDraft();
  },
  a07082cceba12: function (event, args) {
    settle(args[0]);
  },
  a1ab45eb7e8de: function (event, args) {
    moderate(args[0], "approve");
  },
  a1edc313dc246: function (event, args) {
    moderate(args[0], "remove");
  },
  a4b8e6c715a0f: function (event, args) {
    resetWriter(args[0]);
  },
  ad303ee0cc076: function (event, args) {
    profile();
  },
  a86849427b1fd: function (event, args) {
    newUser();
  },
  deskMore: function () {
    const open = this.getAttribute("aria-expanded") === "true";
    this.setAttribute("aria-expanded", String(!open));
    this.textContent = open ? "Más" : "Menos";
  },
  deskSection: function () {
    const target = document.getElementById(this.dataset.target);
    if (target.tagName === "DETAILS") target.open = true;
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start" });
  },
  activityRange: function () {
    $("#activityData").innerHTML = activityChart(
      panelData.month || [],
      Number(this.value),
    );
  },
  chooseWork: function () {
    updateBatch();
  },
  selectWorks: function () {
    for (const box of document.querySelectorAll(
      "#workRows [data-work-state]:not([hidden]) .workChoice",
    ))
      box.checked = this.checked;
    updateBatch();
  },
  clearWorks: function () {
    for (const box of document.querySelectorAll("#workRows .workChoice"))
      box.checked = false;
    updateBatch();
    $("#selectWorks").focus();
  },
  copyWorks: async function () {
    const links = selectedWorks()
      .filter((w) => w.state === "PUBLISHED")
      .map((w) => location.origin + url(w));
    if (!links.length) return;
    await navigator.clipboard.writeText(links.join("\n"));
    $("#selectionCount").textContent = links.length + " enlaces copiados";
  },
  exportWorks: function () {
    const href = URL.createObjectURL(
      new Blob(["\ufeff", worksCSV(selectedWorks())], {
        type: "text/csv;charset=utf-8",
      }),
    );
    const link = document.createElement("a");
    link.href = href;
    link.download = "obras-seleccionadas.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  },
  aeac2c43379f6: function (event, args) {
    filterWorks();
  },
  a8b9d0e58fed6: function (event, args) {
    filterWorks();
  },
  a130416ee489e: function (event, args) {
    editorialNotes(args[0]).catch(notify);
  },
  a18d6d0f877c0: function (event, args) {
    return newEdition(args[0]);
  },
  aa23d24bfa86d: function (event, args) {
    editorialNotes(args[0], window.getSelection().toString()).catch(notify);
  },
  aee4d6a6be15b: function (event, args) {
    filterWriter(this, args[0]);
  },
  a88be2d1af47d: function (event, args) {
    return review(args[0]);
  },
  a21bc723d3376: function (event, args) {
    openNavigation();
  },
  ae5c667dc0b1a: function (event, args) {
    this.parentElement.nextElementSibling.style.maxWidth = "360px";
  },
  aead4c15585fe: function (event, args) {
    this.parentElement.nextElementSibling.style.maxWidth = "100%";
  },
};

for (const type of [
  "click",
  "input",
  "change",
  "submit",
  "mousedown",
  "pointerdown",
  "keydown",
  "blur",
  "focus",
  "load",
  "error",
]) {
  document.addEventListener(
    type,
    (event) => {
      const selector =
        type === "click" ? "[data-action]" : "[data-" + type + "-action]";
      let element =
        event.target instanceof Element ? event.target.closest(selector) : null;
      while (element) {
        const action =
          type === "click"
            ? element.dataset.action
            : element.getAttribute("data-" + type + "-action");
        const handler = uiActions[action];
        if (handler) {
          try {
            const args = JSON.parse(
              element.getAttribute("data-" + type + "-args") || "[]",
            );
            const result = handler.call(element, event, args);
            if (result === false) {
              event.preventDefault();
              event.stopPropagation();
            }
            if (result?.catch) result.catch((err) => notify(err));
          } catch (err) {
            if (typeof notify === "function") notify(err);
            else console.error(err);
          }
        }
        if (event.cancelBubble) return;
        element = element.parentElement?.closest(selector);
      }
    },
    ["blur", "focus", "load", "error"].includes(type),
  );
}
