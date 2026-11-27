/**
 * Brand Hub stand-in. Guidelines come from data/brand-book.json;
 * product truth from the public catalogue. Replace this service when
 * the real hub connects. Keep returning { id, status, label, note, book, catalogue }.
 */

import { getAllProducts } from "@/Backend/Repositories/ProductCatalogueRepository";
import { getBrandBook } from "@/Backend/Repositories/BrandBookRepository";

export async function loadBrandHub() {
  const [catalogue, book] = await Promise.all([getAllProducts(), getBrandBook()]);
  return {
    id: "brand-hub",
    status: "stand-in",
    label: "Brand Hub",
    note: `Stand-in brand book plus ${catalogue.length} product pages. Open Brand Hub to read the guidelines.`,
    book,
    catalogue
  };
}
