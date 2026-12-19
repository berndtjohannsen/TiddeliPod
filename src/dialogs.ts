import { descriptionFragment, readableDescription } from "./format.js";
import type { Episode, Podcast } from "./types.js";

/** The removal that is waiting for a yes. */
let pendingRemove: (() => void) | null = null;

/** Ask before a channel or podcast is removed. Cancel does nothing. */
export function askRemove(name: string, remove: () => void): void {
  const panel = document.querySelector<HTMLElement>("#confirm");
  const text = document.querySelector("#confirmText");
  if (!panel || !text) {
    return;
  }
  pendingRemove = remove;
  text.textContent = `Remove ${name}?`;
  panel.hidden = false;
}

/** Hide the description popup. */
export function closeInfo(): void {
  const panel = document.querySelector<HTMLElement>("#info");
  if (panel) {
    panel.hidden = true;
  }
}

/** Hide the confirmation and forget the pending removal. */
export function closeConfirm(): void {
  pendingRemove = null;
  const panel = document.querySelector<HTMLElement>("#confirm");
  if (panel) {
    panel.hidden = true;
  }
}

/** Open the description panel for a channel or a podcast. The website line is optional. */
export function showAbout(title: string, description: string, link = ""): void {
  const panel = document.querySelector<HTMLElement>("#info");
  const heading = document.querySelector("#infoTitle");
  const body = document.querySelector("#infoBody");
  const site = document.querySelector<HTMLAnchorElement>("#infoLink");
  if (!panel || !heading || !body || !site) {
    return;
  }
  heading.textContent = title;
  body.replaceChildren(descriptionFragment(description));
  if (!(body.textContent ?? "").trim()) {
    body.textContent = readableDescription(description);
  }
  if (link) {
    site.hidden = false;
    site.href = link;
    site.textContent = link;
  } else {
    site.hidden = true;
  }
  panel.hidden = false;
}

/** Open the description panel for a podcast. */
export function showInfo(podcast: Podcast): void {
  showAbout(podcast.title, podcast.description, podcast.link);
}

/** Open the description panel for one episode. */
export function showEpisode(episode: Episode): void {
  showAbout(episode.title, episode.description, episode.link);
}

/** Wire the confirm and info popups. Backdrop, Cancel, and Escape leave the list as it is. */
export function wireDialogs(): void {
  document.querySelector("#infoClose")?.addEventListener("click", () => {
    closeInfo();
  });
  document.querySelector("#info")?.addEventListener("click", (event) => {
    if (event.target === event.currentTarget) {
      closeInfo();
    }
  });
  document.querySelector("#confirmCancel")?.addEventListener("click", () => {
    closeConfirm();
  });
  document.querySelector("#confirm")?.addEventListener("click", (event) => {
    if (event.target === event.currentTarget) {
      closeConfirm();
    }
  });
  document.querySelector("#confirmRemove")?.addEventListener("click", () => {
    const remove = pendingRemove;
    closeConfirm();
    remove?.();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeInfo();
      closeConfirm();
    }
  });
}
