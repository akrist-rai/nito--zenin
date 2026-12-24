"""The copy of the map app for the internet: what goes to the server, and what must never reach the public folder."""

import gzip
import json
import struct

import pytest

from scripts.online import data, leaks, pack, sent, server, wide


def test_buildings_become_one_file_that_can_be_read_in_parts(tmp_path):
    (tmp_path / "1-2.tile").write_bytes(b"low ones")
    (tmp_path / "far-1-1.tile").write_bytes(b"high ones" * 50)
    file = pack(tmp_path)
    size = struct.unpack("<I", file[:4])[0]
    where = json.loads(file[4 : 4 + size])
    assert set(where) == {"1-2", "far-1-1"}
    for name, (at, long) in where.items():
        assert gzip.decompress(file[4 + size + at :][:long]) == (tmp_path / f"{name}.tile").read_bytes()
    assert pack(tmp_path) == file


def test_speeds_go_to_the_server_and_a_city_without_them_still_goes(tmp_path, capsys):
    streets, india = tmp_path / "s", tmp_path / "i"
    streets.mkdir()
    (india / "delhi").mkdir(parents=True)
    for name in ("delhi", "mumbai"):
        (streets / f"{name}.streets").write_bytes(b"x")
        (streets / f"{name}.places.json").write_text("[]")
    (india / "delhi/streets.flow").write_bytes(b"speeds")
    assert data(tmp_path / "data", streets, india) == ["delhi", "mumbai"]
    assert gzip.decompress((tmp_path / "data/india/delhi/streets.flow.gz").read_bytes()) == b"speeds"
    assert not (tmp_path / "data/india/mumbai").exists()
    assert "mumbai has no bus readings" in capsys.readouterr().out


@pytest.mark.parametrize("name", ["streets.flow.gz", "a/delhi.streets", "delhi.places.json.gz"])
def test_a_private_file_in_the_public_folder_is_found(tmp_path, name):
    (tmp_path / "map.html").write_text("page")
    assert leaks(tmp_path) == []
    (tmp_path / name).parent.mkdir(exist_ok=True)
    (tmp_path / name).write_bytes(b"x")
    assert leaks(tmp_path) == [name]


def test_the_server_stands_on_its_own(tmp_path):
    server(tmp_path)
    assert "./allocation.js" in (tmp_path / "lib/share.ts").read_text()
    for f in (tmp_path / "lib").glob("*.ts"):
        assert "../.." not in f.read_text(), f.name


def test_the_size_counts_the_files_a_function_names(tmp_path):
    built = tmp_path / "out"
    (built / "f.func").mkdir(parents=True)
    (tmp_path / "speeds.gz").write_bytes(b"12345")
    (built / "f.func/.vc-config.json").write_text(json.dumps({"filePathMap": {"data/speeds.gz": "speeds.gz"}}))
    assert tmp_path / "speeds.gz" in sent(built, tmp_path)
    assert sum(f.stat().st_size for f in sent(built, tmp_path)) > 5


def test_the_wide_view_is_asked_for_in_the_words_of_the_page(tmp_path):
    (tmp_path / "delhi").mkdir()
    for name in ("far-731-426", "5850-3410"):
        (tmp_path / "delhi" / f"{name}.tile").write_bytes(b"x")
    assert wide(tmp_path) == ["/api/buildings?city=delhi&tile=far-731-426&v=2"]
