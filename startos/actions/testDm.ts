import { T } from '@start9labs/start-sdk'
import { configJson } from '../fileModels/config.json'
import { sdk } from '../sdk'
import { dataDir } from '../utils'

type TestResult = {
  ok: boolean
  relaysOk: number
  relaysTotal: number
  errors: string[]
  botNpub: string
}

export const testDm = sdk.Action.withoutInput(
  // id
  'test-dm',

  // metadata
  async ({ effects }) => ({
    name: 'Test-DM senden',
    description: 'Schickt sofort eine Test-Nachricht an deine npub',
    warning: null,
    allowedStatuses: 'any',
    group: null,
    visibility: 'enabled',
  }),

  // run
  async ({ effects }): Promise<T.ActionResult & { version: '1' }> => {
    const npub = await configJson.read((c) => c.recipientNpub).once()
    if (!npub) {
      return {
        version: '1' as const,
        title: 'Test-DM',
        message:
          'Bitte zuerst in den **Einstellungen** deine npub eintragen.',
        result: null,
      }
    }

    const res = await sdk.SubContainer.withTemp(
      effects,
      { imageId: 'lnd-waechter' },
      sdk.Mounts.of().mountVolume({
        volumeId: 'main',
        subpath: null,
        mountpoint: dataDir,
        readonly: false,
      }),
      'test-dm',
      async (sub) =>
        sub.exec(['node', '/app/test.mjs'], { timeout: 60_000 }),
    )

    let parsed: TestResult | null = null
    try {
      const out = String(res.stdout ?? '').trim().split('\n').pop() ?? ''
      parsed = JSON.parse(out) as TestResult
    } catch {
      parsed = null
    }

    if (!parsed) {
      return {
        version: '1' as const,
        title: 'Test-DM fehlgeschlagen',
        message: 'Die Test-Nachricht konnte nicht gesendet werden.',
        result: {
          type: 'multiline' as const,
          value: `${String(res.stdout ?? '')}\n${String(res.stderr ?? '')}`.trim(),
          copyable: true,
          qr: false,
          filename: null,
          masked: false,
        },
      }
    }

    const message = parsed.ok
      ? `✅ Test-DM an **${parsed.relaysOk} von ${parsed.relaysTotal}** Relays gesendet. Schau in deinem Nostr-Client nach.\n\nFalls nichts ankommt: Trag in den Einstellungen die DM-Relays deines Clients ein. Der Client muss NIP-17-Nachrichten anzeigen können (z. B. Amethyst oder 0xchat).`
      : `❌ Kein Relay hat die Nachricht angenommen.\n\n${parsed.errors.map((e) => `- ${e}`).join('\n')}`

    return {
      version: '1' as const,
      title: 'Test-DM',
      message,
      result: parsed.botNpub
        ? {
            type: 'group' as const,
            value: [
              {
                type: 'single' as const,
                name: 'npub des Bots (Absender)',
                description: null,
                value: parsed.botNpub,
                copyable: true,
                qr: false,
                masked: false,
                launchable: false,
              },
            ],
          }
        : null,
    }
  },
)
