/**
 * Workadu MCP Tools — Ergani (Greek Labor Information System)
 *
 * Tools for managing Ergani employees, digital work cards (clock in / clock out),
 * submissions (cards, schedules, leaves, overtime), and employee events
 * through the Workadu Dingo API v2.
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { WorkaduClient } from '../client/workadu-client.js';

function jsonResult(result: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
  };
}

function errorResult(action: string, error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return {
    content: [{ type: 'text' as const, text: `Error ${action}: ${message}` }],
    isError: true,
  };
}

export function registerErganiTools(server: McpServer, client: WorkaduClient): void {

  // ─── List Ergani Employees ────────────────────────────────────────

  server.tool(
    'list_ergani_employees',
    'List active employees of the company for Ergani, ordered by id, with cursor pagination. Returns id (used as employee_id in submit_ergani_work_card), fullname, vat_number, branch_id, and ergani_enabled.',
    {
      cursor: z.number().int().positive().optional().describe('Cursor from meta.cursor.next of the previous page'),
      limit: z.number().int().min(1).max(100).optional().describe('Page size (1-100, default 20)'),
    },
    { title: 'List Ergani Employees', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    async (params) => {
      try {
        const result = await client.get('/ergani/employees', {
          cursor: params.cursor,
          limit: params.limit,
        });
        return jsonResult(result);
      } catch (error) {
        return errorResult('listing Ergani employees', error);
      }
    },
  );

  // ─── Sync Employees from Ergani ───────────────────────────────────

  server.tool(
    'sync_ergani_employees',
    'Import/sync active employees registered in Ergani into Workadu. Creates new employees (up to plan limit), updates existing employees by AFM, and skips terminated employees.',
    {},
    { title: 'Sync Ergani Employees', readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    async () => {
      try {
        const result = await client.post('/ergani/employees/sync');
        return jsonResult(result);
      } catch (error) {
        return errorResult('syncing Ergani employees', error);
      }
    },
  );

  // ─── List Ergani Submissions ──────────────────────────────────────

  server.tool(
    'list_ergani_submissions',
    'List Ergani submissions (work cards, schedules, leaves, overtime), newest first, with cursor pagination and optional filters.',
    {
      employee_id: z.number().int().positive().optional().describe('Filter by employee ID'),
      type: z.string().optional().describe('Filter by Ergani document type (e.g. WRKCardSE, WTOWeek, WTODaily, WTODailyA, WTOLeave, WTOLeaveC, OvTimeA)'),
      flow: z.enum(['in', 'out']).optional().describe('Filter work cards by flow: in (clock in) or out (clock out)'),
      status: z.enum(['submitted', 'failed', 'cancelled']).optional().describe('Filter by submission status'),
      reference_date_from: z.string().optional().describe('Filter submissions with reference_date >= YYYY-MM-DD'),
      reference_date_to: z.string().optional().describe('Filter submissions with reference_date <= YYYY-MM-DD'),
      cursor: z.number().int().positive().optional().describe('Cursor from meta.cursor.next of the previous page'),
      limit: z.number().int().min(1).max(100).optional().describe('Page size (1-100, default 20)'),
    },
    { title: 'List Ergani Submissions', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    async (params) => {
      try {
        const result = await client.get('/ergani/submissions', {
          employee_id: params.employee_id,
          type: params.type,
          flow: params.flow,
          status: params.status,
          reference_date_from: params.reference_date_from,
          reference_date_to: params.reference_date_to,
          cursor: params.cursor,
          limit: params.limit,
        });
        return jsonResult(result);
      } catch (error) {
        return errorResult('listing Ergani submissions', error);
      }
    },
  );

  // ─── Get Ergani Submission ────────────────────────────────────────

  server.tool(
    'get_ergani_submission',
    'Get a specific Ergani submission by ID, including the exact payload document sent to Ergani.',
    {
      id: z.number().int().positive().describe('The Ergani submission ID'),
    },
    { title: 'Get Ergani Submission', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    async (params) => {
      try {
        const result = await client.get(`/ergani/submissions/${params.id}`);
        return jsonResult(result);
      } catch (error) {
        return errorResult(`getting Ergani submission ${params.id}`, error);
      }
    },
  );

  // ─── Submit Ergani Work Card ──────────────────────────────────────

  server.tool(
    'submit_ergani_work_card',
    'Submit a digital work card (WRKCardSE) clock-in or clock-out to Ergani. For real-time cards, pass only employee_id and flow. For late/retroactive cards, also pass date, time, and reason (001, 002, or 003).',
    {
      employee_id: z.number().int().positive().describe('Active employee ID (from list_ergani_employees)'),
      flow: z.enum(['in', 'out']).describe('Clock in (in) or clock out (out)'),
      date: z.string().optional().describe('Date of a late card (YYYY-MM-DD). Requires time and reason.'),
      time: z.string().optional().describe('Time of a late card (HH:MM). Required when date is provided.'),
      reason: z.enum(['001', '002', '003']).optional().describe('Late submission reason code (required with date): 001=power/telecom problem, 002=employer system problem, 003=ERGANI connection problem'),
      reference_date: z.string().optional().describe('Working day the card belongs to (YYYY-MM-DD), when it differs from date (e.g. night shift ending after midnight)'),
    },
    { title: 'Submit Ergani Work Card', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    async (params) => {
      try {
        const body: Record<string, unknown> = {
          employee_id: params.employee_id,
          flow: params.flow,
        };
        if (params.date !== undefined) body.date = params.date;
        if (params.time !== undefined) body.time = params.time;
        if (params.reason !== undefined) body.reason = params.reason;
        if (params.reference_date !== undefined) body.reference_date = params.reference_date;

        const result = await client.post('/ergani/work-cards', body);
        return jsonResult(result);
      } catch (error) {
        return errorResult('submitting Ergani work card', error);
      }
    },
  );

  // ─── Resend Ergani Submission ─────────────────────────────────────

  server.tool(
    'resend_ergani_submission',
    'Resend a failed Ergani work card (WRKCardSE) submission as a late card (reason 002) with its original date and time.',
    {
      id: z.number().int().positive().describe('The failed work card submission ID to resend'),
    },
    { title: 'Resend Ergani Submission', readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    async (params) => {
      try {
        const result = await client.post(`/ergani/submissions/${params.id}/resend`);
        return jsonResult(result);
      } catch (error) {
        return errorResult(`resending Ergani submission ${params.id}`, error);
      }
    },
  );

  // ─── Cancel Ergani Submission ─────────────────────────────────────

  server.tool(
    'cancel_ergani_submission',
    'Cancel an accepted Ergani submission by its protocol. Only submissions with status "submitted" can be cancelled; failed ones should be deleted instead.',
    {
      id: z.number().int().positive().describe('The submitted Ergani submission ID to cancel'),
    },
    { title: 'Cancel Ergani Submission', readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
    async (params) => {
      try {
        const result = await client.post(`/ergani/submissions/${params.id}/cancel`);
        return jsonResult(result);
      } catch (error) {
        return errorResult(`cancelling Ergani submission ${params.id}`, error);
      }
    },
  );

  // ─── Get Ergani Submission PDF ────────────────────────────────────

  server.tool(
    'get_ergani_submission_pdf',
    'Download the official Ergani PDF of a submitted (non-failed, non-cancelled) submission.',
    {
      id: z.number().int().positive().describe('The submitted Ergani submission ID'),
    },
    { title: 'Get Ergani Submission PDF', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    async (params) => {
      try {
        const result = await client.getBinary(`/ergani/submissions/${params.id}/pdf`);
        const filename = result.filename ?? `ergani-submission-${params.id}.pdf`;
        return {
          content: [
            {
              type: 'resource' as const,
              resource: {
                uri: `workadu://ergani/submissions/${params.id}/pdf`,
                mimeType: result.contentType,
                blob: result.data.toString('base64'),
              },
            },
            {
              type: 'text' as const,
              text: JSON.stringify({
                id: params.id,
                filename,
                mime_type: result.contentType,
                size_bytes: result.data.length,
              }, null, 2),
            },
          ],
        };
      } catch (error) {
        return errorResult(`getting PDF for Ergani submission ${params.id}`, error);
      }
    },
  );

  // ─── Delete Ergani Submission ─────────────────────────────────────

  server.tool(
    'delete_ergani_submission',
    'Delete a failed Ergani submission from Workadu. Submissions accepted by Ergani or already cancelled cannot be deleted (cancel submitted ones instead).',
    {
      id: z.number().int().positive().describe('The failed Ergani submission ID to delete'),
    },
    { title: 'Delete Ergani Submission', readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
    async (params) => {
      try {
        await client.delete(`/ergani/submissions/${params.id}`);
        return jsonResult({ deleted: true, id: params.id });
      } catch (error) {
        return errorResult(`deleting Ergani submission ${params.id}`, error);
      }
    },
  );

  // ─── List Ergani Events ───────────────────────────────────────────

  server.tool(
    'list_ergani_events',
    'List employee events (scheduled shifts and clock-in/clock-out working periods with Ergani protocols), newest start first, with cursor pagination.',
    {
      date_from: z.string().optional().describe('Filter events ending on or after this date (YYYY-MM-DD)'),
      date_to: z.string().optional().describe('Filter events starting on or before this date (YYYY-MM-DD)'),
      employee_id: z.number().int().positive().optional().describe('Filter by employee ID'),
      status: z.enum(['orphan_submission', 'submitted', 'active', 'draft', 'cancelled']).optional().describe('Filter by event status'),
      cursor: z.string().optional().describe('String cursor from meta.cursor.next of the previous page'),
      limit: z.number().int().min(1).max(100).optional().describe('Page size (1-100, default 20)'),
    },
    { title: 'List Ergani Events', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    async (params) => {
      try {
        const result = await client.get('/ergani/events', {
          date_from: params.date_from,
          date_to: params.date_to,
          employee_id: params.employee_id,
          status: params.status,
          cursor: params.cursor,
          limit: params.limit,
        });
        return jsonResult(result);
      } catch (error) {
        return errorResult('listing Ergani events', error);
      }
    },
  );

  // ─── Sync Card Submissions / Events from Ergani ───────────────────

  server.tool(
    'sync_ergani_events',
    'Import real working time (card submissions) and declared work schedules from Ergani into Workadu events for a date range (max 31 days).',
    {
      date_from: z.string().describe('First day of the sync period (YYYY-MM-DD)'),
      date_to: z.string().describe('Last day of the sync period (YYYY-MM-DD, on or after date_from, max 31 days range)'),
    },
    { title: 'Sync Ergani Events', readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    async (params) => {
      try {
        const result = await client.post('/ergani/events/sync', {
          date_from: params.date_from,
          date_to: params.date_to,
        });
        return jsonResult(result);
      } catch (error) {
        return errorResult('syncing Ergani events', error);
      }
    },
  );
}
