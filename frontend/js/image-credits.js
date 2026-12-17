(function () {
  const status = document.getElementById("creditStatus");
  const grid = document.getElementById("creditGrid");
  const unavailable = document.getElementById("creditUnavailable");
  const messages = {
    uz: {
      author: "Muallif",
      license: "Litsenziya",
      source: "Asl rasm",
      changes: "O'zgartirish",
      unchanged: "O'zgartirish kiritilmagan.",
      resized: "Commons saytidan eni 960 px bo'lgan kichik rasm yuklab olindi.",
      total: (count) => `${count} ta rasm uchun mualliflik va litsenziya ma'lumotlari.`,
      error: "Rasm manbalarini yuklab bo'lmadi."
    },
    ru: {
      author: "Автор",
      license: "Лицензия",
      source: "Оригинал изображения",
      changes: "Изменения",
      unchanged: "Без изменений.",
      resized: "Загружена уменьшенная копия Commons шириной 960 пикселей.",
      total: (count) => `Сведения об авторах и лицензиях для ${count} изображений.`,
      error: "Не удалось загрузить источники изображений."
    },
    en: {
      author: "Author",
      license: "License",
      source: "Original image",
      changes: "Changes",
      unchanged: "No modification.",
      resized: "Downloaded as a 960px-wide Commons thumbnail.",
      total: (count) => `Author and license information for ${count} images.`,
      error: "Could not load image credits."
    }
  };
  let credits = null;
  let renderId = 0;
  function lang() {
    const value = typeof ktLang === "function" ? ktLang() : document.documentElement.lang;
    return messages[value] ? value : "uz";
  }

  function makeLink(url, label) {
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = label;
    return link;
  }

  function addCredit(credit, name, text) {
    const article = document.createElement("article");
    article.className = "credit-card";

    const image = document.createElement("img");
    image.src = `/img/${encodeURIComponent(credit.image)}`;
    image.alt = name;
    image.loading = "lazy";
    article.append(image);

    const body = document.createElement("div");
    body.className = "credit-card-body";
    const heading = document.createElement("h2");
    heading.textContent = name;
    body.append(heading);

    const author = document.createElement("p");
    author.textContent = `${text.author}: ${credit.author}`;
    body.append(author);

    const license = document.createElement("p");
    license.append(`${text.license}: `, makeLink(credit.licenseUrl, credit.license));
    body.append(license);

    const source = document.createElement("p");
    source.append(`${text.source}: `, makeLink(credit.sourceUrl, credit.title));
    body.append(source);

    const changes = document.createElement("p");
    const change = credit.changes === "No modification."
      ? text.unchanged
      : credit.changes === "Downloaded as a 960px-wide Commons thumbnail."
        ? text.resized
        : credit.changes;
    changes.textContent = `${text.changes}: ${change}`;
    body.append(changes);

    article.append(body);
    grid.append(article);
  }

  function addUnavailable(item) {
    const paragraph = document.createElement("p");
    paragraph.textContent = `${item.speciesName}: ${item.reason}`;
    unavailable.append(paragraph);
  }

  async function loadCredits() {
    const id = ++renderId;
    const text = messages[lang()];
    if (!credits) {
      const response = await fetch("/img/animal-image-credits.json");
      if (!response.ok) throw new Error(`Image credits request failed (${response.status})`);
      credits = await response.json();
    }
    const response = await fetch(`/api/species?lang=${lang()}&limit=1000`);
    if (!response.ok) throw new Error(`Species names request failed (${response.status})`);
    const species = await response.json();
    if (id !== renderId) return;
    const names = new Map(species.results.map((item) => [item.id, item.name]));
    grid.textContent = "";
    unavailable.textContent = "";
    credits.images.forEach((credit) => addCredit(credit, names.get(credit.speciesId) || `Species ${credit.speciesId}`, text));
    credits.unavailable.forEach(addUnavailable);
    status.textContent = text.total(credits.images.length);
  }

  function refresh() {
    loadCredits().catch((error) => {
      status.textContent = `${messages[lang()].error} (${error.message})`;
      console.error(error);
    });
  }
  document.addEventListener("kt:lang", refresh);
  refresh();
})();
