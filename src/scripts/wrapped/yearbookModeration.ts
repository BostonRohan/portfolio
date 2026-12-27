import type {
  SignaturePage,
  SignatureStatus,
} from "../../utils/yearbookSignature.ts";
import { signaturePreview } from "./signaturePad.ts";

const endpoint = "/api/wrapped/yearbook-moderation";

function startModeration(root: HTMLElement): void {
  const form = root.querySelector<HTMLFormElement>("[data-moderation-form]")!;
  const key = root.querySelector<HTMLInputElement>("#moderation-key")!;
  const filters = root.querySelector<HTMLElement>("[data-moderation-filters]")!;
  const tabs = [
    ...filters.querySelectorAll<HTMLButtonElement>("[data-moderation-filter]"),
  ];
  const list = root.querySelector<HTMLElement>("[data-moderation-list]")!;
  const status = root.querySelector<HTMLElement>("[data-moderation-status]")!;
  const more = root.querySelector<HTMLButtonElement>("[data-moderation-more]")!;

  let moderationKey = "";
  let filter: "pending" | "approved" = "pending";
  let next: number | null = null;
  let busy = false;

  function setBusy(value: boolean): void {
    busy = value;
    for (const button of root.querySelectorAll("button"))
      button.disabled = value;
  }

  async function moderate(
    id: number,
    action: SignatureStatus,
    item: HTMLElement,
  ): Promise<void> {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch(endpoint, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${moderationKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ id, status: action }),
      });
      if (!response.ok) throw new Error("Update failed");
      item.remove();
      status.textContent =
        action === "approved" ? "Signature approved." : "Signature hidden.";
    } catch {
      status.textContent = "Couldn't update that signature.";
    } finally {
      setBusy(false);
    }
  }

  async function load(append = false): Promise<void> {
    if (busy) return;
    setBusy(true);
    status.textContent = "Loading signatures…";
    try {
      const params = new URLSearchParams({ status: filter });
      if (append && next !== null) params.set("before", String(next));
      const response = await fetch(`${endpoint}?${params}`, {
        headers: { Authorization: `Bearer ${moderationKey}` },
      });
      if (response.status === 401) {
        moderationKey = "";
        filters.hidden = true;
        more.hidden = true;
        list.replaceChildren();
        key.focus();
        status.textContent = "Invalid moderation key.";
        return;
      }
      if (!response.ok) throw new Error("Queue unavailable");
      const page: SignaturePage = await response.json();
      if (!append) list.replaceChildren();
      for (const { id, signature } of page.entries) {
        const item = document.createElement("li");
        item.className = "yearbook-moderation-entry";
        item.append(signaturePreview(signature));
        const actions = document.createElement("div");
        actions.className = "yearbook-actions";
        const options =
          filter === "pending"
            ? ([
                ["Approve", "approved"],
                ["Reject", "rejected"],
              ] as const)
            : ([["Hide", "pending"]] as const);
        for (const [label, action] of options) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "portfolio-contact-action";
          button.textContent = label;
          button.setAttribute("aria-label", `${label} signature ${id}`);
          button.addEventListener(
            "click",
            () => void moderate(id, action, item),
          );
          actions.append(button);
        }
        item.append(actions);
        list.append(item);
      }
      next = page.next;
      more.hidden = next === null;
      filters.hidden = false;
      status.textContent = list.childElementCount
        ? ""
        : `No ${filter} signatures.`;
    } catch {
      status.textContent = "Couldn't load signatures.";
    } finally {
      setBusy(false);
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (busy) return;
    moderationKey = key.value.trim();
    key.value = "";
    void load();
  });

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      filter =
        tab.dataset.moderationFilter === "approved" ? "approved" : "pending";
      tabs.forEach((other) =>
        other.setAttribute("aria-pressed", String(other === tab)),
      );
      list.replaceChildren();
      more.hidden = true;
      void load();
    });
  });

  more.addEventListener("click", () => void load(true));
}

const root = document.querySelector<HTMLElement>("[data-yearbook-moderation]");
if (root) startModeration(root);
