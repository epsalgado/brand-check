import { readJsonData } from "@/Backend/Persistence/JsonFileStore";

/** Pretend brand book / Brand Hub guidelines stand-in. */
export async function getBrandBook() {
  return readJsonData("brand-book.json");
}
