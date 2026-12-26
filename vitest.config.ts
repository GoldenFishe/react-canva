import {playwright} from "@vitest/browser-playwright";
import {defineConfig} from "vitest/config";

const browser = process.env.TEST_BROWSER ?? "chrome";
if (!["chromium","chrome","firefox","webkit"].includes(browser)) throw Error("Unsupported TEST_BROWSER");

export default defineConfig({
    test: {
        browser: {
            enabled: true,
            headless: true,
            provider: playwright(browser === "chrome" ? {launchOptions: {channel: "chrome"}} : {}),
            instances: [{browser: browser === "firefox" || browser === "webkit" ? browser : "chromium"}],
        },
    },
});
