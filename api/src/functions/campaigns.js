const { app } = require('@azure/functions')
const sql = require('mssql')

const statuses = new Set(['Draft', 'Scheduled', 'Sent', 'Cancelled'])
let poolPromise

function getPool() {
  const connectionString = process.env.SQL_CONNECTION_STRING
  if (!connectionString) throw new Error('SQL_CONNECTION_STRING is not configured.')
  if (!poolPromise) {
    poolPromise = new sql.ConnectionPool(connectionString).connect().catch(error => {
      poolPromise = undefined
      throw error
    })
  }
  return poolPromise
}

function result(status, jsonBody) {
  return { status, jsonBody }
}

function parseDate(value) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function toIso(value) {
  return value == null ? null : new Date(value).toISOString()
}

function mapCampaign(row) {
  return {
    id: String(row.Id),
    title: row.Title,
    start: toIso(row.StartAt),
    ...(row.EndAt ? { end: toIso(row.EndAt) } : {}),
    backgroundColor: row.Status === 'Scheduled' ? '#168b78' : row.Status === 'Sent' ? '#d67737' : '#6857d9',
    extendedProps: {
      status: row.Status,
      timeZoneId: row.TimeZoneId,
      audience: row.Audience,
      notes: row.Notes,
    },
  }
}

function logFailure(context, error) {
  context.error('Campaign API request failed.', error)
  return result(500, { error: 'The campaign request could not be completed.' })
}

app.http('health', {
  route: 'health',
  methods: ['GET'],
  authLevel: 'anonymous',
  handler: async (request, context) => {
    const configured = Boolean(process.env.SQL_CONNECTION_STRING)
    if (!configured) {
      return result(500, { ok: false, sqlConnectionConfigured: false, error: 'SQL_CONNECTION_STRING_MISSING' })
    }

    try {
      const pool = await getPool()
      await pool.request().query('SELECT 1 AS connected;')
      return result(200, { ok: true, sqlConnectionConfigured: true, databaseConnection: 'ok' })
    } catch (error) {
      context.error('SQL health check failed.', error)
      const safeCode = typeof error.code === 'string' ? error.code : 'SQL_CONNECTION_FAILED'
      const safeNumber = Number.isInteger(error.number) ? error.number : undefined
      return result(500, {
        ok: false,
        sqlConnectionConfigured: true,
        databaseConnection: 'failed',
        errorCode: safeCode,
        ...(safeNumber !== undefined ? { sqlErrorNumber: safeNumber } : {}),
      })
    }
  },
})

app.http('campaigns', {
  route: 'campaigns',
  methods: ['GET', 'POST'],
  authLevel: 'anonymous',
  handler: async (request, context) => {
    try {
      const pool = await getPool()
      if (request.method === 'GET') {
        const start = parseDate(request.query.get('start'))
        const end = parseDate(request.query.get('end'))
        if (!start || !end || end <= start) return result(400, { error: 'A valid start and end date range is required.' })

        const rows = await pool.request()
          .input('start', sql.DateTimeOffset(0), start)
          .input('end', sql.DateTimeOffset(0), end)
          .query(`
            SELECT Id, Title, StartAt, EndAt, TimeZoneId, Status, Audience, Notes
            FROM dbo.Campaigns
            WHERE StartAt < @end AND (EndAt IS NULL OR EndAt >= @start)
            ORDER BY StartAt;
          `)
        return result(200, rows.recordset.map(mapCampaign))
      }

      const body = await request.json()
      const title = typeof body.title === 'string' ? body.title.trim() : ''
      const startAt = parseDate(body.startAt)
      const endAt = body.endAt ? parseDate(body.endAt) : null
      const status = statuses.has(body.status) ? body.status : 'Draft'
      if (!title || title.length > 200 || !startAt || (body.endAt && !endAt) || (endAt && endAt < startAt)) {
        return result(400, { error: 'Provide a title up to 200 characters and a valid send time.' })
      }

      const inserted = await pool.request()
        .input('title', sql.NVarChar(200), title)
        .input('startAt', sql.DateTimeOffset(0), startAt)
        .input('endAt', sql.DateTimeOffset(0), endAt)
        .input('timeZoneId', sql.NVarChar(64), typeof body.timeZoneId === 'string' ? body.timeZoneId.slice(0, 64) : 'UTC')
        .input('status', sql.NVarChar(20), status)
        .input('audience', sql.NVarChar(200), typeof body.audience === 'string' ? body.audience.slice(0, 200) : null)
        .input('notes', sql.NVarChar(2000), typeof body.notes === 'string' ? body.notes.slice(0, 2000) : null)
        .query(`
          INSERT INTO dbo.Campaigns (Title, StartAt, EndAt, TimeZoneId, Status, Audience, Notes)
          OUTPUT INSERTED.Id, INSERTED.Title, INSERTED.StartAt, INSERTED.EndAt,
                 INSERTED.TimeZoneId, INSERTED.Status, INSERTED.Audience, INSERTED.Notes
          VALUES (@title, @startAt, @endAt, @timeZoneId, @status, @audience, @notes);
        `)
      return result(201, mapCampaign(inserted.recordset[0]))
    } catch (error) {
      return logFailure(context, error)
    }
  },
})

app.http('campaignById', {
  route: 'campaigns/{id:int}',
  methods: ['PATCH', 'DELETE'],
  authLevel: 'anonymous',
  handler: async (request, context) => {
    try {
      const id = Number(request.params.id)
      const pool = await getPool()
      if (request.method === 'DELETE') {
        const deleted = await pool.request()
          .input('id', sql.Int, id)
          .query(`
            DELETE FROM dbo.Campaigns
            OUTPUT DELETED.Id
            WHERE Id = @id;
          `)
        return deleted.recordset.length ? result(200, { id }) : result(404, { error: 'Campaign not found.' })
      }

      const body = await request.json()
      const startAt = parseDate(body.startAt)
      const endAt = body.endAt ? parseDate(body.endAt) : null
      if (!startAt || (body.endAt && !endAt) || (endAt && endAt < startAt)) {
        return result(400, { error: 'Provide a valid send time.' })
      }

      const fields = {
        title: typeof body.title === 'string' ? body.title.trim() : null,
        timeZoneId: typeof body.timeZoneId === 'string' ? body.timeZoneId.slice(0, 64) : null,
        status: statuses.has(body.status) ? body.status : null,
        audience: typeof body.audience === 'string' ? body.audience.slice(0, 200) : null,
        notes: typeof body.notes === 'string' ? body.notes.slice(0, 2000) : null,
      }
      if (fields.title !== null && (!fields.title || fields.title.length > 200)) {
        return result(400, { error: 'Campaign name must be between 1 and 200 characters.' })
      }

      const updated = await pool.request()
        .input('id', sql.Int, id)
        .input('startAt', sql.DateTimeOffset(0), startAt)
        .input('endAt', sql.DateTimeOffset(0), endAt)
        .input('title', sql.NVarChar(200), fields.title)
        .input('timeZoneId', sql.NVarChar(64), fields.timeZoneId)
        .input('status', sql.NVarChar(20), fields.status)
        .input('audience', sql.NVarChar(200), fields.audience)
        .input('notes', sql.NVarChar(2000), fields.notes)
        .input('updateAudience', sql.Bit, Object.hasOwn(body, 'audience'))
        .input('updateNotes', sql.Bit, Object.hasOwn(body, 'notes'))
        .query(`
          UPDATE dbo.Campaigns
          SET StartAt = @startAt, EndAt = @endAt,
              Title = COALESCE(@title, Title),
              TimeZoneId = COALESCE(@timeZoneId, TimeZoneId),
              Status = COALESCE(@status, Status),
              Audience = CASE WHEN @updateAudience = 1 THEN @audience ELSE Audience END,
              Notes = CASE WHEN @updateNotes = 1 THEN @notes ELSE Notes END,
              UpdatedAt = SYSUTCDATETIME()
          OUTPUT INSERTED.Id, INSERTED.Title, INSERTED.StartAt, INSERTED.EndAt,
                 INSERTED.TimeZoneId, INSERTED.Status, INSERTED.Audience, INSERTED.Notes
          WHERE Id = @id;
        `)
      return updated.recordset.length ? result(200, mapCampaign(updated.recordset[0])) : result(404, { error: 'Campaign not found.' })
    } catch (error) {
      return logFailure(context, error)
    }
  },
})
