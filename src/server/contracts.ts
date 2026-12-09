import { z } from "zod";
import { instant, label, lotTerms, money, offerTerms, quoteTerms } from "../domain/terms";
import { MAX_LOTS } from "../domain/engine";

const id = z.uuid();
const revision = z.number().int().positive();
const reference = z.string().trim().min(1).max(250);
const note = z.string().trim().min(1).max(1000);
const agreement = { agreementId: id, version: revision };
const lot = { lotId: id, version: revision };

export const selectionSchema = z.object({
  agreementId: id.optional(),
  version: revision.optional(),
  offerId: id,
  quoteId: id,
  lotIds: z.array(id).min(1).max(MAX_LOTS),
  exactLotIds: z.array(id).min(1).max(MAX_LOTS).optional(),
}).refine(({ agreementId, version }) => Boolean(agreementId) === Boolean(version));

export const commandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("draftLot"), farmerId: id, terms: lotTerms }),
  z.object({ type: z.literal("correctLot"), ...lot, terms: lotTerms }),
  z.object({ type: z.literal("understandLot"), ...lot }),
  z.object({ type: z.literal("confirmLot"), ...lot }),
  z.object({ type: z.literal("withdrawLot"), ...lot }),
  z.object({ type: z.literal("addOffer"), buyerId: id, terms: offerTerms }),
  z.object({ type: z.literal("addQuote"), terms: quoteTerms }),
  z.object({ type: z.literal("submitBuyerEvidence"), evidence: note, scope: label, expiresAt: instant }),
  z.object({ type: z.literal("reviewBuyer"), buyerId: id, decision: z.enum(["reviewed", "rejected"]) }),
  z.object({ type: z.literal("publish"), selection: selectionSchema, fingerprint: z.string().regex(/^[a-f0-9]{64}$/) }),
  z.object({ type: z.literal("accept"), ...agreement }),
  z.object({ type: z.literal("decline"), ...agreement }),
  z.object({ type: z.literal("book"), ...agreement, reference }),
  z.object({ type: z.literal("cancelBooking"), ...agreement }),
  z.object({ type: z.literal("handover"), ...agreement, reference }),
  z.object({
    type: z.literal("deliver"), ...agreement, reference,
    accepted: z.array(z.object({ lotId: id, grams: z.number().int().min(0).max(100_000_000) })).min(1).max(MAX_LOTS),
  }),
  z.object({ type: z.literal("reportPayment"), ...agreement, payeeId: id, paise: money.positive(), reference }),
  z.object({ type: z.literal("confirmReceipt"), ...agreement, paymentId: id }),
  z.object({ type: z.literal("raiseIssue"), ...agreement, description: note }),
  z.object({ type: z.literal("resolveIssue"), ...agreement, issueId: id, resolution: note }),
]);

export const envelopeSchema = z.object({ actorId: id, key: id, command: commandSchema });
export type Selection = z.infer<typeof selectionSchema>;
export type Command = z.infer<typeof commandSchema>;
export type Envelope = z.infer<typeof envelopeSchema>;
export type CommandReceipt = { entityId?: string; version?: number };
