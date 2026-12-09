import { extractConditions, gemini, PROMPT_VERSION } from "../src/server/gemini";

try {
  const result = await extractConditions(gemini(), "I can supply 100 kg of red onion. I need ₹26/kg net after freight.", "en", new Date());
  if (result.fields.quantityKg.value !== "100" || result.fields.minimumRupees.value !== "26") {
    throw new Error("The live extraction did not preserve the known weight and rate.");
  }
  console.log(`Live Gemini smoke passed for ${process.env.GEMINI_MODEL}, prompt ${PROMPT_VERSION}.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : "Gemini smoke failed.");
  process.exitCode = 1;
}
