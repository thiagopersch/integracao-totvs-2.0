/**
 * Flows that only exist as web pages (Google OAuth of Agenda / Sheets, legal texts): opened in the
 * system's in-app browser on the configured server. The user signs in there with the web session;
 * the app refreshes its data when the browser closes.
 */
import * as WebBrowser from "expo-web-browser"

import { getApiBaseUrl } from "@/api/client"

export async function openWebPage(path: string): Promise<void> {
  const base = getApiBaseUrl()
  if (!base) throw new Error("Configure o endereço do servidor.")
  await WebBrowser.openBrowserAsync(`${base}${path.startsWith("/") ? path : `/${path}`}`, {
    presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
    dismissButtonStyle: "close",
  })
}
