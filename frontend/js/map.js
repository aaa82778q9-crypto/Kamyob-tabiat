/* Kamyob Tabiat — turlar xaritasi (Leaflet + OpenStreetMap, bepul, API kalit shart emas) */
(function () {
  const CATEGORY_COLOR = { plants: "#7a9b57", animals: "#c98a3d", underwater: "#3d86c9", birds: "#b5503d", fish: "#3db0c9", reptiles: "#8a9b3d", amphibians: "#4fa87a", insects: "#c9b13d", fungi: "#a06bb5" };

  async function initSpeciesMap() {
    const container = document.getElementById("speciesMap");
    if (!container || typeof L === "undefined") return;

    const map = L.map(container, { scrollWheelZoom: false }).setView([20, 30], 2);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 18
    }).addTo(map);

    const markers = L.layerGroup().addTo(map);

    async function loadMarkers() {
      markers.clearLayers();
      const lang = (typeof ktLang === "function") ? ktLang() : (document.documentElement.lang || "uz");
      try {
        const r = await fetch(`/api/map/species?lang=${lang}`);
        const data = await r.json();
        const withLocation = (data.results || []).filter(s => typeof s.lat === "number");
        withLocation.forEach(s => {
          const color = CATEGORY_COLOR[s.category] || "#cea052";
          const marker = L.circleMarker([s.lat, s.lng], {
            radius: 7, color, fillColor: color, fillOpacity: 0.85, weight: 2
          });
          const imgHtml = s.image_url ? `<img src="${escapeMapHtml(s.image_url)}" alt="" loading="lazy" style="width:100%;height:90px;object-fit:cover;border-radius:6px;margin-bottom:6px;">` : "";
          marker.bindPopup(`
            <div style="font-family:sans-serif;min-width:160px;">
              ${imgHtml}
              <strong style="display:block;margin-bottom:2px;">${escapeMapHtml(s.name)}</strong>
              <span style="font-size:12px;color:#666;">${escapeMapHtml(s.red_book ? s.red_book.name : "")}</span><br><a href="${escapeMapHtml(s.url)}" style="font-weight:600;color:#8a5f10">${(typeof ktText === "function" && lang === "ru") ? "Открыть профиль" : lang === "en" ? "View profile" : "Profilni ko'rish"} →</a>
            </div>
          `);
          marker.addTo(markers);
        });
        if (!withLocation.length) {
          const msg = (typeof ktText === "function") ? ktText('mapNoData') : "Xarita uchun ma'lumot topilmadi.";
          container.insertAdjacentHTML("beforeend", `<div class="map-empty-note">${msg}</div>`);
        }
      } catch (err) {
        console.error("Xaritani yuklashda xato:", err.message);
      }
    }

    function escapeMapHtml(str) {
      return String(str || "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
    }

    await loadMarkers();

    // Til almashtirilganda xaritadagi popup matnlarini ham yangilaymiz
    document.querySelectorAll("#langSwitch [data-lang]").forEach(btn => {
      btn.addEventListener("click", () => setTimeout(loadMarkers, 50));
    });
  }

  document.addEventListener("DOMContentLoaded", initSpeciesMap);
})();
