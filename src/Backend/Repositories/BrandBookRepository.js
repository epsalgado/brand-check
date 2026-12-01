import { readJsonData } from "@/Backend/Persistence/JsonFileStore";
import { getDesignSystemPalette } from "@/Backend/Repositories/DesignSystemRepository";

/**
 * Brand book / Brand Hub guidelines.
 * Voice and claims stay in brand-book.json; palette comes from data/al.json
 * (Alfa Laval Digital Design System) so the Brand Hub panel matches the UI.
 */
export async function getBrandBook() {
  const [book, palette] = await Promise.all([
    readJsonData("brand-book.json"),
    getDesignSystemPalette()
  ]);

  return {
    ...book,
    note: book.note || "Guidelines stand-in. Palette from the Digital Design System (data/al.json).",
    palette: palette.map(({ name, hex }) => ({ name, hex })),
    logo: {
      ...book.logo,
      colors: [
        palette.find((swatch) => swatch.role === "navy")?.hex || "#0B1128",
        palette.find((swatch) => swatch.role === "white")?.hex || "#FFFFFF"
      ],
      ground: palette.find((swatch) => swatch.role === "navy")?.hex || "#0B1128",
      brandBlue: palette.find((swatch) => swatch.role === "blue")?.hex || "#0068FF"
    }
  };
}
