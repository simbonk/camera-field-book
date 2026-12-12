// Universal physical inspection checklist applied to every camera.
export const UNIVERSAL = [
  {
    group: 'Cosmetics & structure',
    items: [
      ['universal_prism_dents', 'Prism and baseplate dents', 'Dents on the prism cap often mean a drop and a shifted prism.'],
      ['universal_door_hinge', 'Film door hinge play', 'Open the back halfway and wiggle it. It should not rock.'],
      ['universal_door_latch', 'Door latch security', 'Close the back and press on it. It should stay firmly shut.'],
      ['universal_pressure_plate', 'Pressure plate straight', 'Sight along the plate. It should be flat and spring back evenly.'],
      ['universal_screws', 'Stripped or missing screws', 'Chewed screw heads mean amateur repair.'],
    ],
  },
  {
    group: 'Seals & mirror box',
    items: [
      ['universal_light_seals', 'Door light seals', 'Press with a fingernail. Crumbly or gummy tar both need replacing.'],
      ['universal_mirror_foam', 'Mirror damper foam', 'Look for sticky residue on the foam strip where the mirror lands.'],
      ['universal_mirror', 'Mirror clean, crisp return', 'Fire at 1/60 and watch the mirror return. No haze or scratches.'],
    ],
  },
  {
    group: 'Shutter & film transport',
    items: [
      ['universal_curtains', 'Curtains / blades', 'Check for creases, pinholes and oil. Never touch them.'],
      ['universal_advance', 'Advance lever smooth', 'One even stroke with no grinding or catching.'],
      ['universal_counter', 'Frame counter advances and resets', 'Counter should step each frame and reset when the back opens.'],
      ['universal_rewind', 'Rewind tension', 'The rewind crank should turn with light, even resistance.'],
      ['universal_speed_sanity', 'Shutter speed sanity', 'Each speed should sound audibly different from the next.'],
      ['universal_self_timer', 'Self-timer (ask first)', 'Do not fire an unknown mechanical self-timer without the seller\'s okay. A seized one can jam.', 'warn'],
    ],
  },
  {
    group: 'Optics & viewfinder',
    items: [
      ['universal_prism_clarity', 'Prism clarity', 'Look for fungus, separation or desilvering against the Light Table.'],
      ['universal_screen', 'Focusing screen', 'Check for scratches, dust and haze.'],
      ['universal_mount', 'Bayonet mount tightness', 'Mount a lens and twist gently. No play.'],
      ['universal_coupling', 'Aperture coupling spring-back', 'Move the coupling tab and let go. It should snap back.'],
    ],
  },
  {
    group: 'Electronics & metering',
    items: [
      ['universal_battery', 'Battery compartment', 'Look for green corrosion and check the cap threads.'],
      ['universal_meter', 'Meter vs EV reference', 'Compare the camera\'s meter with the EV tool. Within ±1 stop is fine.'],
      ['universal_dof', 'DOF preview / stop-down', 'Stop down at f/16. The blades should close and reopen instantly.'],
    ],
  },
];

export const UNIVERSAL_COUNT = UNIVERSAL.reduce((n, g) => n + g.items.length, 0);
