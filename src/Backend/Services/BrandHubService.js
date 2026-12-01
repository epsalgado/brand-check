/**
 * Brand Hub stand-in. Voice/claims from data/brand-book.json; palette from
 * data/al.json (Digital Design System); product truth from the catalogue.
 * Replace this service when the real hub connects.
 * Keep returning { id, status, label, note, book, catalogue }.
 */

import { getAllProducts } from "@/Backend/Repositories/ProductCatalogueRepository";
import { getBrandBook } from "@/Backend/Repositories/BrandBookRepository";

export async function loadBrandHub() {
  const [catalogue, book] = await Promise.all([getAllProducts(), getBrandBook()]);
  return {
    id: "brand-hub",
    status: "stand-in",
    label: "Brand Hub",
    note: `Stand-in brand book, Digital Design System palette, and ${catalogue.length} product pages. Open Brand Hub to read the guidelines.`,
    book,
    catalogue
  };
}
