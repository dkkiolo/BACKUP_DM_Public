import { VersionGraph } from '@start9labs/start-sdk'
import { current } from './current'
import { v_1_0_0_1 } from './v1.0.0_1'
import { v_1_1_0_1 } from './v1.1.0_1'
import { v_1_2_0_1 } from './v1.2.0_1'
import { v_1_3_0_1 } from './v1.3.0_1'
import { v_1_3_1_1 } from './v1.3.1_1'
import { v_1_4_0_1 } from './v1.4.0_1'
import { v_1_4_1_1 } from './v1.4.1_1'
import { v_1_4_2_1 } from './v1.4.2_1'
import { v_1_5_0_1 } from './v1.5.0_1'

export const versionGraph = VersionGraph.of({
  current,
  other: [v_1_5_0_1, v_1_4_2_1, v_1_4_1_1, v_1_4_0_1, v_1_3_1_1, v_1_3_0_1, v_1_2_0_1, v_1_1_0_1, v_1_0_0_1],
})
