import MapLibre
import SwiftUI
import UIKit

/// The campus map: the shared hand-written basemap (packages/shared/map-style.json)
/// plus the same overlays as the web's CampusMap.tsx.
struct CampusMapView: UIViewRepresentable {
    var buildings: [BuildingSummary]
    var washrooms: [WashroomSummary]
    var selectedBuildingId: String?
    var selectedWashroomId: String?
    var threeD: Bool
    /// Space the bottom sheet covers, so camera moves aim at the visible map.
    var bottomInset: CGFloat
    /// Bumped by search to fit the camera to the visible buildings.
    var fitRequest: Int
    var reduceMotion: Bool
    var onSelectBuilding: (String) -> Void
    var onSelectWashroom: (String) -> Void

    static let campusCenter = CLLocationCoordinate2D(latitude: 49.2648, longitude: -123.2515)

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeUIView(context: Context) -> MLNMapView {
        let styleURL = Bundle.main.url(forResource: "map-style", withExtension: "json")
        let map = MLNMapView(frame: .zero, styleURL: styleURL)
        map.delegate = context.coordinator
        map.setCenter(Self.campusCenter, zoomLevel: 15.2, animated: false)
        map.minimumZoomLevel = 13
        map.maximumZoomLevel = 19
        map.showsUserLocation = true
        map.compassViewPosition = .topRight
        map.logoView.isHidden = false
        map.attributionButtonPosition = .bottomLeft
        map.accessibilityLabel = "Campus map"
        map.accessibilityHint = "The washroom list has the same washrooms, for use without the map."

        let tap = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.handleTap(_:)))
        // Let MapLibre's own double-tap-to-zoom win over a single tap.
        for recognizer in map.gestureRecognizers ?? [] where (recognizer as? UITapGestureRecognizer)?.numberOfTapsRequired == 2 {
            tap.require(toFail: recognizer)
        }
        map.addGestureRecognizer(tap)
        context.coordinator.mapView = map
        return map
    }

    func updateUIView(_ map: MLNMapView, context: Context) {
        context.coordinator.parent = self
        context.coordinator.sync()
    }

    // MARK: - Coordinator

    @MainActor
    final class Coordinator: NSObject, @preconcurrency MLNMapViewDelegate {
        var parent: CampusMapView
        weak var mapView: MLNMapView?
        private var styleLoaded = false
        private var lastDataKey = ""
        private var lastSelection: String?
        private var lastThreeD: Bool?
        private var lastFitRequest = 0
        private var lastInset: UIEdgeInsets?
        /// The floating search field and chips cover the top of the map.
        private let topInset: CGFloat = 130

        init(_ parent: CampusMapView) {
            self.parent = parent
        }

        func mapView(_ mapView: MLNMapView, didFinishLoading style: MLNStyle) {
            addOverlays(to: style)
            styleLoaded = true
            sync()
        }

        /// Pushes SwiftUI state into the map, doing only what changed.
        func sync() {
            guard styleLoaded, let map = mapView, let style = map.style else { return }

            let dataKey = "\(parent.buildings.map(\.id).joined())|\(parent.washrooms.count)|\(parent.selectedBuildingId ?? "")|\(parent.selectedWashroomId ?? "")"
            if dataKey != lastDataKey {
                lastDataKey = dataKey
                updateSources(in: style)
            }

            if lastThreeD != parent.threeD {
                let first = lastThreeD == nil
                lastThreeD = parent.threeD
                style.layer(withIdentifier: "building-3d")?.isVisible = parent.threeD
                style.layer(withIdentifier: "building-fill")?.isVisible = !parent.threeD
                if !(first && !parent.threeD) {
                    let camera = map.camera
                    camera.pitch = parent.threeD ? 55 : 0
                    camera.heading = parent.threeD ? 345 : 0
                    map.setCamera(camera, withDuration: parent.reduceMotion ? 0 : 0.6,
                                  animationTimingFunction: CAMediaTimingFunction(name: .easeOut))
                }
            }

            // The sheet's height decides where the visible map is. Changing the
            // inset mid-flight would cancel the camera move, so update it first
            // and re-aim at the selection whenever it changes.
            let selection = parent.selectedWashroomId ?? parent.selectedBuildingId
            let inset = UIEdgeInsets(top: topInset, left: 0, bottom: parent.bottomInset, right: 0)
            let insetChanged = inset != lastInset
            if insetChanged {
                lastInset = inset
                map.setContentInset(inset, animated: false, completionHandler: nil)
            }
            if selection != lastSelection || (insetChanged && selection != nil) {
                lastSelection = selection
                if selection != nil { flyToSelection() }
            }

            if parent.fitRequest != lastFitRequest {
                lastFitRequest = parent.fitRequest
                fitToBuildings()
            }
        }

        // MARK: Camera

        /// The focal motion: whatever is selected glides into the visible map.
        private func flyToSelection() {
            guard let map = mapView else { return }
            var target: CLLocationCoordinate2D?
            var zoom = 16.5
            if let washroom = parent.washrooms.first(where: { $0.id == parent.selectedWashroomId }) {
                target = CLLocationCoordinate2D(latitude: washroom.latitude, longitude: washroom.longitude)
                zoom = 17.5
            } else if let building = parent.buildings.first(where: { $0.id == parent.selectedBuildingId }) {
                target = CLLocationCoordinate2D(latitude: building.centroidLat, longitude: building.centroidLng)
            }
            guard let target else { return }
            map.setCenter(target, zoomLevel: max(map.zoomLevel, zoom), direction: map.direction,
                          animated: !parent.reduceMotion)
        }

        private func fitToBuildings() {
            guard let map = mapView, !parent.buildings.isEmpty else { return }
            let lats = parent.buildings.map(\.centroidLat)
            let lngs = parent.buildings.map(\.centroidLng)
            // One building (or a tight cluster): centre on it rather than zooming all the way in.
            if lats.max()! - lats.min()! < 0.0008, lngs.max()! - lngs.min()! < 0.0012 {
                let center = CLLocationCoordinate2D(latitude: (lats.max()! + lats.min()!) / 2,
                                                    longitude: (lngs.max()! + lngs.min()!) / 2)
                map.setCenter(center, zoomLevel: 17, animated: !parent.reduceMotion)
                return
            }
            let bounds = MLNCoordinateBounds(
                sw: CLLocationCoordinate2D(latitude: lats.min()!, longitude: lngs.min()!),
                ne: CLLocationCoordinate2D(latitude: lats.max()!, longitude: lngs.max()!),
            )
            map.setVisibleCoordinateBounds(bounds, edgePadding: UIEdgeInsets(top: 140, left: 40, bottom: 40, right: 40),
                                           animated: !parent.reduceMotion, completionHandler: nil)
        }

        // MARK: Taps

        @objc func handleTap(_ gesture: UITapGestureRecognizer) {
            guard let map = mapView else { return }
            let point = gesture.location(in: map)
            let box = CGRect(x: point.x - 12, y: point.y - 12, width: 24, height: 24)
            if let dot = map.visibleFeatures(in: box, styleLayerIdentifiers: ["washroom-dots"]).first,
               let id = dot.attribute(forKey: "id") as? String {
                UISelectionFeedbackGenerator().selectionChanged()
                parent.onSelectWashroom(id)
                return
            }
            let layers: Set<String> = ["building-badge", "building-badge-unranked", "building-fill", "building-3d", "building-line"]
            if let feature = map.visibleFeatures(in: box, styleLayerIdentifiers: layers).first,
               let id = feature.attribute(forKey: "id") as? String {
                UISelectionFeedbackGenerator().selectionChanged()
                parent.onSelectBuilding(id)
            }
        }

        // MARK: Layers

        private func addOverlays(to style: MLNStyle) {
            for id in ["buildings", "labels", "badges", "washrooms"] {
                style.addSource(MLNShapeSource(identifier: id, shape: nil))
            }
            let buildings = style.source(withIdentifier: "buildings")!
            let labels = style.source(withIdentifier: "labels")!
            let badges = style.source(withIdentifier: "badges")!
            let washrooms = style.source(withIdentifier: "washrooms")!

            let rank = rankExpression()
            let selected = "selected == 1"

            let fill = MLNFillStyleLayer(identifier: "building-fill", source: buildings)
            fill.fillColor = rank
            fill.fillOpacity = NSExpression(mglJSONObject: ["case", ["==", ["get", "selected"], 1], 0.45, ["==", ["get", "mapped"], 1], 0.28, 0.14])
            style.addLayer(fill)

            let line = MLNLineStyleLayer(identifier: "building-line", source: buildings)
            line.lineColor = rank
            line.lineWidth = NSExpression(mglJSONObject: ["case", ["==", ["get", "selected"], 1], 3, ["==", ["get", "mapped"], 1], 2, 1.5])
            line.lineOpacity = NSExpression(forConstantValue: 0.95)
            style.addLayer(line)

            // Campus buildings at their real height; hidden until 3D is on.
            let extrusion = MLNFillExtrusionStyleLayer(identifier: "building-3d", source: buildings)
            extrusion.fillExtrusionColor = NSExpression(mglJSONObject: [
                "case",
                ["==", ["get", "selected"], 1],
                ["match", ["get", "rank"], "S", "#59ac7f", "A", "#84a856", "B", "#b39b49", "C", "#d48850", "D", "#de7c82", "#989fab"],
                ["==", ["get", "mapped"], 1],
                ["match", ["get", "rank"], "S", "#96c2b1", "A", "#abc09d", "B", "#c3ba96", "C", "#d3b19a", "D", "#d9aab3", "#c3c9d3"],
                "#dde2ea",
            ])
            extrusion.fillExtrusionHeight = NSExpression(mglJSONObject: ["coalesce", ["get", "height"], 12])
            extrusion.fillExtrusionOpacity = NSExpression(forConstantValue: 0.95)
            extrusion.isVisible = false
            style.addLayer(extrusion)

            // Building codes at campus zoom, full names closer in.
            for (id, key, minZoom, maxZoom) in [("building-codes", "code", 15.0, 16.0), ("building-names", "name", 16.0, 24.0)] {
                let label = MLNSymbolStyleLayer(identifier: id, source: labels)
                label.minimumZoomLevel = Float(minZoom)
                label.maximumZoomLevel = Float(maxZoom)
                label.text = NSExpression(forKeyPath: key)
                label.textFontNames = NSExpression(forConstantValue: ["Noto Sans Bold"])
                label.textFontSize = NSExpression(mglJSONObject: ["interpolate", ["linear"], ["zoom"], 15, 10.5, 18, 13.5])
                label.maximumTextWidth = NSExpression(forConstantValue: 8)
                label.textAnchor = NSExpression(forConstantValue: "top")
                label.textOffset = NSExpression(mglJSONObject: ["case", ["==", ["get", "mapped"], 1], ["literal", [0, 1.3]], ["literal", [0, -0.5]]])
                label.textOptional = NSExpression(forConstantValue: true)
                label.textPadding = NSExpression(forConstantValue: 4)
                label.textColor = NSExpression(forConstantValue: UIColor(hex: 0x334155))
                label.textHaloColor = NSExpression(forConstantValue: UIColor.white)
                label.textHaloWidth = NSExpression(forConstantValue: 1.8)
                style.addLayer(label)
            }

            // Ranked buildings: a filled, lettered badge. Unranked: a small hollow ring.
            let badge = MLNCircleStyleLayer(identifier: "building-badge", source: badges)
            badge.predicate = NSPredicate(format: "rank != ''")
            badge.circleRadius = NSExpression(forConstantValue: 12)
            badge.circleColor = rank
            badge.circleStrokeWidth = NSExpression(forConstantValue: 2)
            badge.circleStrokeColor = NSExpression(forConstantValue: UIColor.white)
            style.addLayer(badge)

            let letter = MLNSymbolStyleLayer(identifier: "building-badge-letter", source: badges)
            letter.predicate = NSPredicate(format: "rank != ''")
            letter.text = NSExpression(forKeyPath: "rank")
            letter.textFontNames = NSExpression(forConstantValue: ["Noto Sans Bold"])
            letter.textFontSize = NSExpression(forConstantValue: 13)
            letter.textAllowsOverlap = NSExpression(forConstantValue: true)
            letter.textColor = NSExpression(forConstantValue: UIColor(hex: 0x14111C))
            style.addLayer(letter)

            let ring = MLNCircleStyleLayer(identifier: "building-badge-unranked", source: badges)
            ring.predicate = NSPredicate(format: "rank == ''")
            ring.circleRadius = NSExpression(forConstantValue: 7)
            ring.circleColor = NSExpression(forConstantValue: UIColor.white)
            ring.circleStrokeWidth = NSExpression(forConstantValue: 2.5)
            ring.circleStrokeColor = NSExpression(forConstantValue: UIColor(hex: 0x7E8693))
            style.addLayer(ring)

            let dots = MLNCircleStyleLayer(identifier: "washroom-dots", source: washrooms)
            dots.circleRadius = NSExpression(format: "TERNARY(\(selected), 8, 6)")
            dots.circleColor = rank
            dots.circleStrokeWidth = NSExpression(forConstantValue: 2)
            dots.circleStrokeColor = NSExpression(forConstantValue: UIColor.white)
            style.addLayer(dots)
        }

        private func rankExpression() -> NSExpression {
            NSExpression(mglJSONObject: [
                "match", ["get", "rank"],
                "S", "#249854", "A", "#62931a", "B", "#a58007", "C", "#d46611", "D", "#e35459",
                "#7e8693",
            ])
        }

        private func updateSources(in style: MLNStyle) {
            let selectedBuilding = parent.selectedBuildingId

            var buildingFeatures: [[String: Any]] = []
            var labelFeatures: [[String: Any]] = []
            var badgeFeatures: [[String: Any]] = []
            for building in parent.buildings {
                let centroid: [String: Any] = ["type": "Point", "coordinates": [building.centroidLng, building.centroidLat]]
                labelFeatures.append(feature(centroid, [
                    "id": building.id, "name": building.name, "code": building.code ?? building.name,
                    "mapped": building.washroomCount > 0 ? 1 : 0,
                ]))
                if building.washroomCount > 0, building.id != selectedBuilding {
                    badgeFeatures.append(feature(centroid, ["id": building.id, "rank": building.bestRank?.rawValue ?? ""]))
                }
                guard let footprint = building.footprint else { continue }
                let geometry: [String: Any] = footprint.polygons.count == 1
                    ? ["type": "Polygon", "coordinates": footprint.polygons[0]]
                    : ["type": "MultiPolygon", "coordinates": footprint.polygons]
                var properties: [String: Any] = [
                    "id": building.id, "rank": building.bestRank?.rawValue ?? "",
                    "mapped": building.washroomCount > 0 ? 1 : 0,
                    "selected": building.id == selectedBuilding ? 1 : 0,
                ]
                if let height = building.heightM { properties["height"] = height }
                buildingFeatures.append(feature(geometry, properties))
            }

            // Washroom dots only inside the opened building.
            let open = parent.washrooms.filter { $0.buildingId == selectedBuilding }
            let dotFeatures = open.map { washroom in
                feature(["type": "Point", "coordinates": spread(washroom, among: open)], [
                    "id": washroom.id, "rank": washroom.rankLetter?.rawValue ?? "",
                    "selected": washroom.id == parent.selectedWashroomId ? 1 : 0,
                ])
            }

            setData(buildingFeatures, on: "buildings", in: style)
            setData(labelFeatures, on: "labels", in: style)
            setData(badgeFeatures, on: "badges", in: style)
            setData(dotFeatures, on: "washrooms", in: style)
        }

        private func feature(_ geometry: [String: Any], _ properties: [String: Any]) -> [String: Any] {
            ["type": "Feature", "geometry": geometry, "properties": properties]
        }

        private func setData(_ features: [[String: Any]], on id: String, in style: MLNStyle) {
            guard let source = style.source(withIdentifier: id) as? MLNShapeSource,
                  let data = try? JSONSerialization.data(withJSONObject: ["type": "FeatureCollection", "features": features]),
                  let shape = try? MLNShape(data: data, encoding: String.Encoding.utf8.rawValue)
            else { return }
            source.shape = shape
        }

        /// Washrooms on different floors share a point; fan them out slightly, as the web does.
        private func spread(_ washroom: WashroomSummary, among cluster: [WashroomSummary]) -> [Double] {
            let siblings = cluster.filter { $0.latitude == washroom.latitude && $0.longitude == washroom.longitude }
            guard siblings.count > 1, let index = siblings.firstIndex(of: washroom) else {
                return [washroom.longitude, washroom.latitude]
            }
            let angle = Double(index) / Double(siblings.count) * .pi * 2
            return [washroom.longitude + cos(angle) * 0.00006, washroom.latitude + sin(angle) * 0.00006 * 0.65]
        }
    }
}
