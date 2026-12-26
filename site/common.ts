// Keep the existing Pages measurement ID off local previews and forks.
if (location.hostname === "goldenfishe.github.io" && location.pathname.startsWith("/react-canva/")) {
    const tag = "G-G0EYGYN6R3";
    const script = document.createElement("script");
    script.async = true;
    script.src = "https://www.googletagmanager.com/gtag/js?id=" + tag;
    const layer: unknown[] = [];
    Object.assign(window, {dataLayer: layer});
    function track(..._args: unknown[]) {
        layer.push(arguments);
    }
    track("js", new Date());
    track("config", tag);
    document.head.append(script);
}

export async function copy(value: string, label: HTMLElement) {
    const old = label.dataset.initial ?? label.textContent ?? "";
    label.dataset.initial = old;
    try {
        await navigator.clipboard.writeText(value);
        label.textContent = "Copied!";
        label.classList.add("copied");
        setTimeout(() => { label.textContent = old; label.classList.remove("copied"); }, 1700);
    } catch {
        window.prompt("Copy the text below", value);
    }
}

document.querySelectorAll<HTMLButtonElement>("[data-copy]").forEach(button => {
    button.addEventListener("click", () => {
        const value = document.getElementById(button.dataset.copy!)!.textContent ?? "";
        void copy(value, button.querySelector("span")!);
    });
});
