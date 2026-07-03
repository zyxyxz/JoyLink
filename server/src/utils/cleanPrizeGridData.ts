#!/usr/bin/env tsx
/**
 * Clean up corrupted prize grid data in session.data.prizeGrid.slots
 *
 * Problem: mergeBoardSlots mixed global "待配置" slots with session-specific slots,
 * resulting in duplicate entries (18 slots instead of 9).
 *
 * Solution: For each session, keep only the slots that match module.config.gridSlots IDs.
 */

import Database from 'better-sqlite3'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const dbPath = process.env.SQLITE_PATH || join(__dirname, '../../../data/joylink.sqlite')
const db = new Database(dbPath)

interface GridSlot {
  id: string
  title: string
  subtitle?: string
  weight: number
  position?: number
  revealed?: boolean
}

interface Module {
  id: string
  type: string
  config: {
    gridSlots?: GridSlot[]
  }
}

interface Session {
  id: string
  name: string
  modules: Module[]
  data: {
    prizeGrid?: {
      slots: GridSlot[]
      selections?: any[]
    }
  }
}

interface EventConfig {
  sessions?: Session[]
}

function cleanPrizeGridData(eventId: string) {
  console.log(`\n🔍 Cleaning prize grid data for event: ${eventId}`)

  const row = db.prepare('SELECT config_json FROM events WHERE id = ?').get(eventId) as { config_json: string } | undefined

  if (!row) {
    console.log('❌ Event not found')
    return
  }

  const config: EventConfig = JSON.parse(row.config_json)

  if (!config.sessions) {
    console.log('✅ No sessions found')
    return
  }

  let modified = false

  config.sessions.forEach((session) => {
    const prizeGridModule = session.modules.find((m) => m.type === 'prize-grid') as Module | undefined

    if (!prizeGridModule || !prizeGridModule.config.gridSlots) {
      return
    }

    const configSlotIds = new Set(prizeGridModule.config.gridSlots.map((s) => s.id))
    const currentSlots = session.data?.prizeGrid?.slots || []

    console.log(`\n📦 Session: ${session.name} (${session.id})`)
    console.log(`   Config has ${prizeGridModule.config.gridSlots.length} slots`)
    console.log(`   Data has ${currentSlots.length} slots`)

    if (currentSlots.length === prizeGridModule.config.gridSlots.length) {
      const allMatch = currentSlots.every((slot) => configSlotIds.has(slot.id))
      if (allMatch) {
        console.log('   ✅ Already clean')
        return
      }
    }

    // Filter: keep only slots with IDs in config
    const cleanedSlots = currentSlots
      .filter((slot) => configSlotIds.has(slot.id))
      .map((slot, index) => ({
        ...slot,
        position: index + 1
      }))

    // If no valid slots found, initialize from config
    if (cleanedSlots.length === 0) {
      console.log('   🔄 Initializing from config (all covered)')
      session.data = session.data || {}
      session.data.prizeGrid = {
        slots: prizeGridModule.config.gridSlots.map((slot, index) => ({
          id: slot.id,
          title: slot.title,
          subtitle: slot.subtitle || '',
          weight: slot.weight || 1,
          position: index + 1,
          revealed: false
        })),
        selections: session.data.prizeGrid?.selections || []
      }
      modified = true
    } else {
      console.log(`   🧹 Cleaned: ${currentSlots.length} → ${cleanedSlots.length} slots`)
      session.data = session.data || {}
      session.data.prizeGrid = {
        slots: cleanedSlots,
        selections: session.data.prizeGrid?.selections || []
      }
      modified = true
    }
  })

  if (modified) {
    const updatedJson = JSON.stringify(config)
    db.prepare('UPDATE events SET config_json = ? WHERE id = ?').run(updatedJson, eventId)
    console.log('\n✅ Database updated')
  } else {
    console.log('\n✅ No changes needed')
  }
}

// Run cleanup
const eventId = process.argv[2] || '5BRcw9O4wS'
cleanPrizeGridData(eventId)

db.close()
console.log('\n✨ Done\n')