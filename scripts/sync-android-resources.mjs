// Modified by Z-M-Huang for the independent Diehao fork.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const source = new URL("../src-tauri/icons/android/", import.meta.url);
const destination = new URL("../src-tauri/gen/android/app/src/main/res/", import.meta.url);
const configPath = new URL("../src-tauri/tauri.conf.json", import.meta.url);
const { productName, identifier } = JSON.parse(readFileSync(configPath, "utf8"));
const gradle = readFileSync(new URL("../../../build.gradle.kts", destination), "utf8");
const expectedId = identifier.replaceAll("-", "_");
if (gradle.match(/\bapplicationId\s*=\s*"([^"]+)"/)?.[1] !== expectedId) {
  throw new Error("Stale Android project. Initialize Android in a fresh checkout.");
}
const zhAppLabel = "叠号（独立分支）";
const enAppLabel = productName;

cpSync(source, destination, { recursive: true });

const stringsPath = new URL("values/strings.xml", destination);
const strings = readFileSync(stringsPath, "utf8");
const replaceLabels = (xml, label) =>
  xml.replace(
    /(<string name="(?:app_name|main_activity_title)">)[^<]*(<\/string>)/g,
    (_match, openingTag, closingTag) => `${openingTag}"${label}"${closingTag}`,
  );

const defaultStrings = replaceLabels(strings, enAppLabel);
if (defaultStrings !== strings) {
  writeFileSync(stringsPath, defaultStrings);
}

const zhDir = new URL("values-zh/", destination);
mkdirSync(zhDir, { recursive: true });
const zhStringsPath = new URL("strings.xml", zhDir);
writeFileSync(zhStringsPath, replaceLabels(strings, zhAppLabel));
