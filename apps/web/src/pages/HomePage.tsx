import { flushSync } from "react-dom";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { ChevronRight, MapPinOff, X } from "lucide-react";
import { fetchMap } from "../api/client.ts";
import { AuthDialog } from "../features/auth/AuthDialog.tsx";
import { BuildingPanel } from "../features/buildings/BuildingPanel.tsx";
import { CampusMap } from "../features/map/CampusMap.tsx";
import { FilterBar } from "../features/map/FilterBar.tsx";
import { BottomSheet } from "../features/sheet/BottomSheet.tsx";
import { AddWashroomDialog } from "../features/washrooms/AddWashroomDialog.tsx";
import { DetailPanel } from "../features/washrooms/DetailPanel.tsx";
import {
  activeFilterCount,
  defaultFilters,
  genderLabel,
  filtersFromSearch,
  mapQueryString,
  searchFromFilters,
} from "../lib/filters.ts";
import { useAuth } from "../lib/auth.tsx";
import { useDocumentTitle } from "../lib/useDocumentTitle.ts";

const TIERS = ["S", "A", "B", "C", "D"] as const;

export function HomePage() {
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => filtersFromSearch(params.toString()), [params]);
  const selectedId = params.get("washroom") ?? undefined;
  const selectedBuildingId = params.get("building") ?? undefined;
  const { user } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [locateMessage, setLocateMessage] = useState<string | null>(null);
  const [sheetExpanded, setSheetExpanded] = useState(false);
  // Shared by list rows and the map so each highlights the other.
  const [hoveredBuildingId, setHoveredBuildingId] = useState<string | null>(null);
  useDocumentTitle();

  const resultsRef = useRef<HTMLDivElement>(null);
  const [searchText, setSearchText] = useState(filters.q);
  useEffect(() => {
    const timer = window.setTimeout(() => setSearchText(filters.q), 300);
    return () => window.clearTimeout(timer);
  }, [filters.q]);

  const queryString = mapQueryString({ ...filters, q: searchText });
  const mapQuery = useQuery({
    queryKey: ["map", queryString],
    queryFn: () => fetchMap(queryString),
    // Old results stay up while new ones load, instead of an empty map.
    placeholderData: keepPreviousData,
  });

  function updateFilters(next: typeof filters) {
    const search = new URLSearchParams(searchFromFilters(next));
    if (selectedBuildingId) {
      search.set("building", selectedBuildingId);
    }
    if (selectedId) {
      search.set("washroom", selectedId);
    }
    setParams(search, { replace: next.q !== filters.q });
  }

  /*
   * Selecting a washroom also selects its building, so the map can highlight
   * it and fly there even when the washroom was picked from the list.
   */
  function selectWashroom(id: string) {
    const search = new URLSearchParams(searchFromFilters(filters));
    const buildingId =
      washrooms.find((washroom) => washroom.id === id)?.buildingId ?? selectedBuildingId;
    if (buildingId) {
      search.set("building", buildingId);
    }
    search.set("washroom", id);
    setParams(search);
  }

  function selectBuilding(id: string) {
    const search = new URLSearchParams(searchFromFilters(filters));
    search.set("building", id);
    setParams(search);
  }

  /** Closing a washroom steps back to its building rather than all the way out. */
  function clearWashroom() {
    const search = new URLSearchParams(searchFromFilters(filters));
    if (selectedBuildingId) {
      search.set("building", selectedBuildingId);
    }
    setParams(search);
  }

  function clearBuilding() {
    setParams(new URLSearchParams(searchFromFilters(filters)));
  }

  function clearFilters() {
    updateFilters({ ...defaultFilters });
  }

  /*
   * The nav's sign-in link opens the dialog through ?signin=1, so closing has
   * to drop that parameter too, or the dialog reopens on the next render.
   */
  function closeAuth() {
    setAuthOpen(false);
    if (params.get("signin") === "1") {
      const search = new URLSearchParams(params);
      search.delete("signin");
      setParams(search, { replace: true });
    }
  }

  const washrooms = mapQuery.data?.washrooms ?? [];
  const buildings = mapQuery.data?.buildings ?? [];
  const selectedBuilding = buildings.find((building) => building.id === selectedBuildingId);
  const mappedBuildings = buildings.filter((building) => building.washroomCount > 0).length;
  const activeFilters = activeFilterCount(filters);
  const narrowedBy = [filters.q && "that search", activeFilters > 0 && "these filters"]
    .filter(Boolean)
    .join(" and ");

  // Rows animate in when the results change, but not on the first paint.
  const resultsKey = queryString;
  const [firstResultsKey] = useState(resultsKey);
  const updating = mapQuery.isPlaceholderData;
  const refreshed = resultsKey !== firstResultsKey && !updating;

  const panel = selectedId ? (
    <DetailPanel
      key={JSON.stringify([selectedId, user?.id])}
      washroomId={selectedId}
      onClose={clearWashroom}
      onDismiss={clearBuilding}
      onNeedAuth={() => setAuthOpen(true)}
    />
  ) : (
    selectedBuilding && (
      <BuildingPanel
        building={selectedBuilding}
        washrooms={washrooms.filter((washroom) => washroom.buildingId === selectedBuilding.id)}
        selectedWashroomId={selectedId}
        onSelectWashroom={selectWashroom}
        onAddWashroom={() => (user ? setAdding(true) : setAuthOpen(true))}
        onClose={clearBuilding}
      />
    )
  );

  const resultsHeader = (
    <div className="results-head">
      <div>
        <p className="result-count" aria-live="polite">
          {mapQuery.isError
            ? "Couldn’t load washrooms"
            : mapQuery.isSuccess && !updating
            ? `${washrooms.length}${narrowedBy ? " matching" : ""} washroom${washrooms.length === 1 ? "" : "s"}`
            : "Loading washrooms…"}
        </p>
        {buildings.length > 0 && (
          <p className="result-sub">
            {mappedBuildings} of {buildings.length} buildings mapped
          </p>
        )}
      </div>
      <ul className="tier-legend" aria-label="Community rank tiers, best to worst, then not yet ranked">
        {TIERS.map((letter) => (
          <li key={letter} className={`rank rank-${letter}`}>
            {letter}
          </li>
        ))}
        <li className="rank rank-none" title="Not yet ranked">
          <span aria-hidden="true">–</span>
          <span className="sr-only">Not yet ranked</span>
        </li>
      </ul>
    </div>
  );

  return (
    <div className={panel ? "map-page has-panel" : "map-page"}>
      <a
        className="skip-link"
        href="#results"
        onClick={(event) => {
          event.preventDefault();
          flushSync(() => setSheetExpanded(true));
          resultsRef.current?.focus({ preventScroll: true });
        }}
      >
        Skip to results
      </a>
      <h1 className="sr-only">Find a washroom on campus</h1>

      <CampusMap
        buildings={buildings}
        washrooms={washrooms}
        selectedWashroomId={selectedId}
        selectedBuildingId={selectedBuildingId}
        onSelectWashroom={selectWashroom}
        onSelectBuilding={selectBuilding}
        hoveredBuildingId={hoveredBuildingId}
        onHoverBuilding={setHoveredBuildingId}
        // Until the new results arrive, there is nothing new to zoom to.
        searchQuery={updating ? "" : searchText}
        onLocateError={setLocateMessage}
      />

      <div className="explore">
        <div className="explore-top">
          <FilterBar filters={filters} onChange={updateFilters} />
        </div>

        <BottomSheet
          label="washroom list"
          className="results-sheet"
          expanded={sheetExpanded}
          onExpandedChange={setSheetExpanded}
          peek={resultsHeader}
        >
          <div id="results" ref={resultsRef} tabIndex={-1}>
            {mapQuery.isLoading && (
              <ul className="result-list" aria-label="Loading washrooms">
                {[0, 1, 2, 3, 4].map((row) => (
                  <li key={row} className="skeleton-row" aria-hidden="true">
                    <span className="skeleton skeleton--badge" />
                    <span className="skeleton skeleton--text" />
                  </li>
                ))}
              </ul>
            )}
            {mapQuery.isError && (
              <div role="alert" className="empty-state">
                <p>Couldn’t load washrooms right now.</p>
                <button type="button" className="btn" onClick={() => void mapQuery.refetch()}>
                  Try again
                </button>
              </div>
            )}
            {mapQuery.isSuccess && !updating && washrooms.length === 0 && (
              <div className="empty-state">
                <MapPinOff aria-hidden="true" size={28} />
                <p>
                  {narrowedBy
                    ? `No mapped washrooms match ${narrowedBy}.`
                    : "No washrooms are mapped yet."}
                </p>
                {narrowedBy && (
                  <button type="button" className="btn" onClick={clearFilters}>
                    Clear search and filters
                  </button>
                )}
              </div>
            )}
            {washrooms.length > 0 && (
              <ul
                key={updating ? "updating" : resultsKey}
                aria-busy={updating}
                className={refreshed ? "result-list is-refreshed" : "result-list"}
                onMouseLeave={() => setHoveredBuildingId(null)}
              >
                {washrooms.map((washroom, index) => (
                  <li
                    key={washroom.id}
                    style={{ "--row": Math.min(index, 8) } as CSSProperties}
                  >
                    <button
                      type="button"
                      className={washroom.id === selectedId ? "selected" : undefined}
                      onClick={() => selectWashroom(washroom.id)}
                      onMouseEnter={() => setHoveredBuildingId(washroom.buildingId)}
                      onFocus={() => setHoveredBuildingId(washroom.buildingId)}
                      onBlur={() => setHoveredBuildingId(null)}
                    >
                      <span className={`rank rank-${washroom.rankLetter ?? "none"}`}>
                        {washroom.rankLetter ?? "—"}
                      </span>
                      <span className="row-text">
                        <strong>{washroom.name}</strong>
                        <em>
                          {washroom.buildingName} · Floor {washroom.floor} ·{" "}
                          {genderLabel(washroom.genderType)}
                        </em>
                      </span>
                      <ChevronRight aria-hidden="true" size={16} className="row-chevron" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </BottomSheet>
      </div>

      {locateMessage && (
        <div role="status" className="toast">
          <p>{locateMessage}</p>
          <button
            type="button"
            className="icon-btn"
            aria-label="Dismiss"
            onClick={() => setLocateMessage(null)}
          >
            <X aria-hidden="true" size={16} />
          </button>
        </div>
      )}

      {panel && <div className="detail-card">{panel}</div>}

      {selectedBuilding && (
        <AddWashroomDialog
          key={selectedBuilding.id}
          building={selectedBuilding}
          open={adding}
          onClose={() => setAdding(false)}
        />
      )}
      <AuthDialog open={authOpen || params.get("signin") === "1"} onClose={closeAuth} />
    </div>
  );
}
