import { useEarthquakeStore, EarthquakeEvent } from '../../store/earthquakeStore';

const makeEarthquake = (id: string, hoursAgo: number): EarthquakeEvent => ({
  id,
  magnitude: 4.2,
  location: { latitude: 0, longitude: 0, place: `Place ${id}` },
  depth: 10,
  timestamp: new Date(Date.now() - hoursAgo * 3_600_000),
  url: '',
  alert: null,
  tsunami: 0,
  processed: false,
  notificationSent: false,
  createdAt: new Date(),
  updatedAt: new Date(),
});

describe('earthquakeStore ordering', () => {
  beforeEach(() => {
    useEarthquakeStore.getState().clearEarthquakes();
  });

  it('setEarthquakes sorts events newest-first by occurrence time', () => {
    useEarthquakeStore.getState().setEarthquakes([
      makeEarthquake('old', 3),
      makeEarthquake('new', 1),
      makeEarthquake('mid', 2),
    ]);

    const ids = useEarthquakeStore.getState().earthquakes.map((e) => e.id);
    expect(ids).toEqual(['new', 'mid', 'old']);
  });

  it('setEarthquakes deduplicates by id and keeps newest-first order', () => {
    useEarthquakeStore.getState().setEarthquakes([
      makeEarthquake('new', 1),
      makeEarthquake('new', 1),
      makeEarthquake('old', 5),
    ]);

    const events = useEarthquakeStore.getState().earthquakes;
    expect(events).toHaveLength(2);
    expect(events.map((e) => e.id)).toEqual(['new', 'old']);
  });

  it('addEarthquake keeps the list sorted newest-first', () => {
    useEarthquakeStore
      .getState()
      .setEarthquakes([makeEarthquake('old', 10), makeEarthquake('mid', 5)]);

    useEarthquakeStore.getState().addEarthquake(makeEarthquake('newest', 1));

    const ids = useEarthquakeStore.getState().earthquakes.map((e) => e.id);
    expect(ids).toEqual(['newest', 'mid', 'old']);
  });
});