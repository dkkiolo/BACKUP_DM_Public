import { manifest as lndManifest } from 'lnd-startos/startos/manifest'
import { controlHostId, restPort } from 'lnd-startos/startos/interfaces'
import { configJson } from './fileModels/config.json'
import { statusJson } from './fileModels/status.json'
import { storeJson } from './fileModels/store.json'
import { sdk } from './sdk'
import { dataDir, lndMountpoint, rootCaPath } from './utils'

export const main = sdk.setupMain(async ({ effects }) => {
  console.info('Starte LND-Wächter …')

  // Restart the monitor whenever the settings change
  const config = await configJson.read().const(effects)
  await storeJson.read((s) => s.botSecret).const(effects)

  // LND's REST API on the internal bridge (re-resolved if LND is reinstalled)
  const lndAddr = await sdk.host
    .getBridgeAddress(effects, {
      packageId: 'lnd',
      hostId: controlHostId,
      internalPort: restPort,
    })
    .const()

  const mounts = sdk.Mounts.of()
    .mountVolume({
      volumeId: 'main',
      subpath: null,
      mountpoint: dataDir,
      readonly: false,
    })
    // Only LND's read-only tier: readonly.macaroon + tls.cert
    .mountDependency<typeof lndManifest>({
      dependencyId: 'lnd',
      volumeId: 'public',
      subpath: 'readonly',
      mountpoint: lndMountpoint,
      readonly: true,
    })

  const sub = sdk.SubContainer.of(
    effects,
    { imageId: 'lnd-waechter' },
    mounts,
    'waechter-sub',
  )

  // LND's REST port sits behind the StartOS proxy, whose certificate chains
  // to the server's root CA. Trust it inside the container.
  await sub.writeFile(rootCaPath, await sdk.getRootCa(effects))

  return sdk.Daemons.of(effects).addDaemon('waechter', {
    subcontainer: sub,
    exec: {
      command: ['node', '/app/monitor.mjs'],
      env: {
        LND_REST_URL: lndAddr ? `https://${lndAddr}` : '',
        LND_MACAROON: `${lndMountpoint}/readonly.macaroon`,
        DATA_DIR: dataDir,
        NODE_EXTRA_CA_CERTS: rootCaPath,
      },
    },
    ready: {
      display: 'Überwachung',
      fn: async () => {
        if (!config?.recipientNpub) {
          return {
            result: 'failure' as const,
            message:
              'Bitte die Aktion „Einstellungen“ ausführen und deine npub eintragen.',
          }
        }
        if (!lndAddr) {
          return {
            result: 'failure' as const,
            message: 'LND ist nicht installiert oder noch nicht erreichbar.',
          }
        }
        const s = await statusJson.read().once()
        if (!s || !s.lastCheck) {
          return {
            result: 'starting' as const,
            message: 'Erste Prüfung läuft …',
          }
        }
        if (s.sosRunning) {
          return {
            result: 'success' as const,
            message: 'StartOS-Backup läuft – Kanal-Prüfung pausiert',
          }
        }
        if (s.quiet) {
          return {
            result: 'success' as const,
            message: `Pause – keine Prüfung (letzte: ${s.lastCheck})`,
          }
        }
        if (!s.lndOk) {
          return {
            result: 'failure' as const,
            message: `LND antwortet nicht: ${s.lastError || 'unbekannter Fehler'}`,
          }
        }
        return {
          result: 'success' as const,
          message: `${s.active} Kanäle online, ${s.inactive} offline · letzte Prüfung ${s.lastCheck}`,
        }
      },
    },
    requires: [],
  })
})
