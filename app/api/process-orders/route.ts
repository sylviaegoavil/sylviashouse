/**
 * POST /api/process-orders
 *
 * Receives the confirmed preview and saves orders, new workers,
 * and processing logs to the database.
 */

import { NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase-server";
import { adicionalesAbiertos, composeAdicionalNotes, splitAdicionalNotes } from "@/lib/adicional-notes";
import type {
  ProcessOrdersRequest,
  ProcessOrdersResult,
  ParseErrorEntry,
} from "@/lib/types";

export async function POST(request: NextRequest) {
  try {
    const body: ProcessOrdersRequest = await request.json();
    const {
      groupId,
      fileName,
      confirmedOrders,
      newWorkers,
      confirmedAdicionales,
      replaceDuplicates,
    } = body;

    if (!groupId) {
      return Response.json(
        { error: "Se requiere un grupo" },
        { status: 400 }
      );
    }

    const supabase = createServerSupabaseClient();
    const errors: ParseErrorEntry[] = [];
    let ordersCreated = 0;
    let ordersReplaced = 0;
    let newWorkersAdded = 0;

    // ── 1. Add new workers ──
    for (const nw of newWorkers) {
      // Check if already exists
      const { data: existing } = await supabase
        .from("workers")
        .select("id")
        .eq("group_id", groupId)
        .eq("doc_number", nw.docNumber)
        .maybeSingle();

      if (!existing) {
        const { error: insertErr } = await supabase.from("workers").insert({
          group_id: groupId,
          full_name: nw.name.trim().toUpperCase(),
          doc_number: nw.docNumber,
          doc_type: nw.docNumber.length === 9 ? "CE" : "DNI",
          is_active: true,
        });

        if (insertErr) {
          errors.push({
            rawText: `${nw.name}/${nw.docNumber}`,
            date: "",
            errorType: "bad_format",
            message: `Error al agregar trabajador: ${insertErr.message}`,
          });
        } else {
          newWorkersAdded++;
        }
      }
    }

    // ── 2. Process confirmed orders ──
    // Build a snapshot of orders that ALREADY exist in the DB before this run.
    // Duplicate detection compares only against this snapshot so that legitimate
    // repeated orders within the same batch (same worker + same day, confirmed by
    // the user in the "Repetidos" tab) are still inserted.
    const dates = [...new Set(confirmedOrders.map((o) => o.date))];
    const { data: preExisting } = await supabase
      .from("orders")
      .select("id, worker_id, order_date")
      .eq("group_id", groupId)
      .in("order_date", dates);

    // Map of "workerId|date" → order id for pre-existing rows
    const preExistingMap = new Map<string, string>();
    for (const row of preExisting ?? []) {
      preExistingMap.set(`${row.worker_id}|${row.order_date}`, row.id);
    }

    for (const order of confirmedOrders) {
      const key = `${order.workerId}|${order.date}`;
      const existingId = preExistingMap.get(key);

      if (existingId) {
        if (replaceDuplicates) {
          await supabase.from("orders").delete().eq("id", existingId);
          preExistingMap.delete(key);
          ordersReplaced++;
        } else {
          continue;
        }
      }

      const { error: orderErr } = await supabase.from("orders").insert({
        worker_id: order.workerId,
        group_id: groupId,
        order_date: order.date,
        source: order.source,
        notes: order.notes,
      });

      if (orderErr) {
        errors.push({
          rawText: order.rawText,
          date: order.date,
          errorType: "bad_format",
          message: `Error al guardar pedido: ${orderErr.message}`,
        });
      } else {
        ordersCreated++;
      }
    }

    // ── 3. Save adicionales (every group) as orders: worker_id = null, is_additional = true ──
    // TXT-origin rows use source='whatsapp'; manual ones ('manual') are never touched.
    // Re-uploading replaces the TXT adicionales of every date covered by this upload.
    let adicionalesCreated = 0;
    if (confirmedAdicionales) {
      // Billed months (before ADICIONALES_DESDE) are never touched: their TXT
      // adicionales are neither removed nor added, whatever the upload contains.
      const adicDates = [
        ...new Set([
          ...confirmedOrders.map((o) => o.date),
          ...confirmedAdicionales.map((a) => a.date),
        ]),
      ].filter(adicionalesAbiertos);
      const toInsert = confirmedAdicionales.filter((a) => adicionalesAbiertos(a.date));

      // Comments added in the grid survive a re-upload: same day + same TXT text.
      const keptComments = new Map<string, string[]>();
      if (adicDates.length > 0) {
        const { data: prevAdic } = await supabase
          .from("orders")
          .select("order_date, notes")
          .eq("group_id", groupId)
          .eq("is_additional", true)
          .eq("source", "whatsapp")
          .is("worker_id", null)
          .in("order_date", adicDates);
        for (const row of prevAdic ?? []) {
          const { txt, comment } = splitAdicionalNotes(row.notes, "whatsapp");
          if (!comment) continue;
          const key = `${row.order_date}|${txt}`;
          keptComments.set(key, [...(keptComments.get(key) ?? []), comment]);
        }

        const { error: delErr } = await supabase
          .from("orders")
          .delete()
          .eq("group_id", groupId)
          .eq("is_additional", true)
          .eq("source", "whatsapp")
          .is("worker_id", null)
          .in("order_date", adicDates);

        if (delErr) {
          errors.push({
            rawText: "",
            date: "",
            errorType: "bad_format",
            message: `Error al limpiar adicionales previos: ${delErr.message}`,
          });
        }
      }

      if (toInsert.length > 0) {
        const rows = toInsert.map((a) => {
          const prev = keptComments.get(`${a.date}|${a.rawText.trim()}`);
          const comment = a.note || prev?.shift() || null;
          return {
            worker_id: null,
            group_id: groupId,
            order_date: a.date,
            source: "whatsapp",
            notes: composeAdicionalNotes(a.rawText, comment),
            is_additional: true,
          };
        });
        const { error: adicErr } = await supabase.from("orders").insert(rows);
        if (adicErr) {
          errors.push({
            rawText: "",
            date: "",
            errorType: "bad_format",
            message: `Error al guardar adicionales: ${adicErr.message}`,
          });
        } else {
          adicionalesCreated = rows.length;
        }
      }
    }

    // ── 4. Create processing log ──
    const { data: log, error: logErr } = await supabase
      .from("processing_logs")
      .insert({
        group_id: groupId,
        file_name: fileName,
        total_orders: confirmedOrders.length,
        matched: ordersCreated + ordersReplaced,
        unmatched: 0,
        new_workers_added: newWorkersAdded,
      })
      .select("id")
      .single();

    if (logErr) {
      console.error("Error creating processing log:", logErr);
    }

    // ── 5. Save parsing errors ──
    if (log && errors.length > 0) {
      for (const err of errors) {
        await supabase.from("parsing_errors").insert({
          processing_log_id: log.id,
          group_id: groupId,
          order_date: err.date || "1970-01-01",
          raw_text: err.rawText,
          error_type: err.errorType,
          expected_value: null,
          actual_value: null,
        });
      }
    }

    const result: ProcessOrdersResult = {
      ordersCreated,
      ordersReplaced,
      adicionalesCreated,
      newWorkersAdded,
      processingLogId: log?.id || "",
      errors,
    };

    return Response.json(result);
  } catch (error) {
    console.error("Error in process-orders:", error);
    return Response.json(
      {
        error:
          "Error al procesar pedidos: " +
          (error instanceof Error ? error.message : String(error)),
      },
      { status: 500 }
    );
  }
}
