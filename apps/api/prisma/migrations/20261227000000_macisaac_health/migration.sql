-- https://macisaacnursing.ubc.ca/about/our-places/macisaac-health-building
-- https://learningspaces.ubc.ca/buildings/macisaac-health-building-mihb/
-- Public building hours differ from classroom and lecture theatre hours.
UPDATE "Building"
SET name = 'MacIsaac Health Building', code = 'MIHB',
    hours = CASE WHEN hours IS NULL OR hours = 'Building hours not recorded.'
      THEN 'Mon–Fri 07:30–22:00, Sat 08:30–19:00, Sun 08:30–22:00'
      ELSE hours END
WHERE "sourceId" IN ('VBL10442', 'seed-GWHB');
