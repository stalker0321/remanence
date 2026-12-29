"""Strict coarse geometry/chooser data, never free-form metadata."""
from typing import Annotated, Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

# Every bundled style, keyed by its grammar: the 33 frozen treatments, their
# refinements, the character styles and the postcard-pack styles (grammars 28-59).
# Mirrors protocol/fixtures/style-digests-v1.json and web/src/collage/styles.json;
# tests/test_anonymous_telemetry.py fails if they drift apart.
STYLES: dict[str, frozenset[str]] = {
    "g5": frozenset({"press", "blue-letter", "poster", "kiosk", "late-edition", "blue-letter-sound"}),
    "g6": frozenset({"signal", "night-air", "tape", "cassis"}),
    "g11": frozenset({"plum", "construction", "pool", "night-signal", "linen"}),
    "g12": frozenset({"telemetry", "folio", "blueprint", "rust-film", "tracing-paper"}),
    "g17": frozenset({"espresso", "aubergine", "lacquer", "citrus", "cobalt", "aubergine-r2", "lacquer-r2"}),
    "g18": frozenset({"proof", "ochre", "gallery", "mint-mount"}),
    "g20": frozenset({"evergreen", "studio", "record-shop", "midnight-sleeve"}),
    "g21": frozenset({"ink-letter", "correspondence", "typewriter", "sage-letter", "correspondence-r2"}),
    "g22": frozenset({"apricot", "mineral", "brass", "marquee", "peony", "brass-r2"}),
    "g23": frozenset({"glacier", "ultraviolet", "traffic", "sea-glass", "ultraviolet-r2"}),
    "g24": frozenset({"orchid", "ember", "lime-pulse", "coral-pulse", "amaranth-ink"}),
    "g25": frozenset({"darkroom", "rose-stock", "registration", "contact-sheet", "night-print",
                     "rose-stock-r2", "registration-r2"}),
    "g26": frozenset({"saffron", "blue-hour", "seam", "dusk", "saffron-r2", "tidal-light"}),
    "g27": frozenset({"nocturne", "porcelain", "museum", "ember-hero", "nocturne-r2"}),
    "g28": frozenset({"salt-linen", "aegean", "carbon-print"}),
    "g29": frozenset({"celadon-mist", "clay-veil"}),
    "g30": frozenset({"kyoto-cedar", "violet-fog"}),
    "g31": frozenset({"red-sun", "silver-tide", "fig-leaf"}),
    "g32": frozenset({"olive-stone", "persimmon"}),
    "g33": frozenset({"porto-petrol", "turmeric-reel", "daylight-blue"}),
    "g34": frozenset({"reflex-blue", "pink-guava"}),
    "g35": frozenset({"opera-wine", "apricot-press"}),
    "g36": frozenset({"willow-chalk", "sunlit-travertine", "pine-velvet"}),
    "g37": frozenset({"coffee-flash", "violet-smoke"}),
    "g38": frozenset({"lacquer-cut", "polar-cut", "sumi-cut"}),
    "g39": frozenset({"celluloid-ink", "neon-reel"}),
    "g40": frozenset({"pool-step", "pistachio-step"}),
    "g41": frozenset({"radio-iris", "mint-vinyl", "rose-vinyl"}),
    "g42": frozenset({"volcanic-proof", "iris-proof"}),
    "g43": frozenset({"amalfi-spritz", "marina-signal", "fondente"}),
    "g44": frozenset({"dusk-orchid", "camellia-screen", "station-sodium"}),
    "g45": frozenset({"arnica-lens", "glacier-rust"}),
    "g46": frozenset({"limoncello", "malachite", "fuchsia-line"}),
    "g47": frozenset({"vermilion-press", "rain-check"}),
    "g48": frozenset({"lipstick", "fig-serif", "four-inks"}),
    "g49": frozenset({"safelight", "lightbox"}),
    "g50": frozenset({"lilac-axis", "cherry-sky"}),
    "g51": frozenset({"midnight-chrome", "soot-orange", "street-lamp", "violet-lime", "petrol-pink"}),
    "g52": frozenset({"burgundy-brass", "pine-mint", "black-white", "soot-orange-trail",
                     "violet-lime-trail"}),
    "g53": frozenset({"alfama-cobalt", "alfama-green-tile", "alfama-night-tejo", "alfama-pink-facade",
                     "alfama-miradouro", "alfama-atlantic", "alfama-graphite"}),
    "g54": frozenset({"gracht-brick", "gracht-delft", "gracht-green-shutters", "gracht-tulip",
                     "gracht-night-canal", "gracht-gable-paper", "gracht-wet-cobble"}),
    "g55": frozenset({"vltava-theatre-green", "vltava-velvet-box", "vltava-secession", "vltava-evening-sky",
                     "vltava-golden-roofs", "vltava-danube-morning", "vltava-graphite"}),
    "g56": frozenset({"koto-rice-paper", "koto-indigo", "koto-matcha", "koto-temple-red",
                     "koto-persimmon", "koto-morning-mist", "koto-sumi"}),
    "g57": frozenset({"marmo-green-marble", "marmo-verona-rose", "marmo-lapis", "marmo-night-duomo",
                     "marmo-siena-sunset", "marmo-carrara-sea", "marmo-pietra-serena"}),
    "g58": frozenset({"matinee-red-title", "matinee-yellow-title", "matinee-developing", "matinee-white-screen",
                     "matinee-golden-hour", "matinee-pool", "matinee-olive-velvet", "matinee-silver-screen"}),
    "g59": frozenset({"pause-paper", "pause-sage", "pause-butter", "pause-plum",
                     "pause-apricot", "pause-sea-morning", "pause-graphite"}),
}
# A draft offers up to every bundled style once.
Index = Annotated[int, Field(ge=0, le=191)]
FaceCoordinate = Annotated[int, Field(ge=0, le=16)]
CropCoordinate = Annotated[int, Field(ge=0, le=10000)]
FaceBox = Annotated[list[FaceCoordinate], Field(min_length=4, max_length=4)]
CropBox = Annotated[list[CropCoordinate], Field(min_length=4, max_length=4)]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, hide_input_in_errors=True)


class Variant(StrictModel):
    grammar: str = Field(max_length=3)
    style: str = Field(max_length=32)

    @model_validator(mode="after")
    def allowlisted_pair(self):
        if self.style not in STYLES.get(self.grammar, ()):
            raise ValueError("unsupported variant")
        return self


class Design(StrictModel):
    photo_count: int = Field(ge=1, le=12)
    text_bucket: Literal["none", "short", "long"]
    music: bool
    cover: bool
    available: list[Variant] = Field(min_length=1, max_length=192)
    shown: list[Index] = Field(max_length=256)
    selected: Index
    sequence_truncated: bool

    @model_validator(mode="after")
    def valid_indices(self):
        if self.selected >= len(self.available) or any(i >= len(self.available) for i in self.shown):
            raise ValueError("invalid variant index")
        if any(a == b for a, b in zip(self.shown, self.shown[1:])):
            raise ValueError("consecutive appearances must be deduplicated")
        return self


def valid_box(box: list[int], scale: int) -> bool:
    x, y, w, h = box
    return w > 0 and h > 0 and x + w <= scale and y + h <= scale


class Crop(Variant):
    slot: int = Field(ge=0, le=11)
    aspect_bucket: Literal["portrait", "square", "landscape", "panorama"]
    faces: list[FaceBox] = Field(max_length=16)
    focus_grid: list[Annotated[int, Field(ge=0, le=15)]] = Field(min_length=64, max_length=64)
    initial: CropBox
    final: CropBox
    edited: bool

    @model_validator(mode="after")
    def bounded_geometry(self):
        if not all(valid_box(box, 16) for box in self.faces):
            raise ValueError("invalid face box")
        if not valid_box(self.initial, 10000) or not valid_box(self.final, 10000):
            raise ValueError("invalid crop box")
        if not self.edited and self.initial != self.final:
            raise ValueError("unchanged crop differs")
        return self


class TelemetryReport(StrictModel):
    schema_version: Literal[1]
    crop_policy: Literal["balanced-v1"]
    analysis_version: Literal["import-field-3.3"]
    design: Design | None = None
    crops: list[Crop] | None = Field(default=None, min_length=1, max_length=12)

    @field_validator("schema_version", mode="before")
    @classmethod
    def actual_integer_version(cls, value):
        if type(value) is not int:
            raise ValueError("invalid schema version")
        return value

    @model_validator(mode="after")
    def components(self):
        if self.design is None and self.crops is None:
            raise ValueError("empty report")
        if self.crops is not None:
            if len({c.slot for c in self.crops}) != len(self.crops):
                raise ValueError("duplicate slot")
            if self.design is not None:
                variant = self.design.available[self.design.selected]
                if any(c.slot >= self.design.photo_count or c.grammar != variant.grammar or
                       c.style != variant.style for c in self.crops):
                    raise ValueError("crop does not belong to selected candidate")
        return self
