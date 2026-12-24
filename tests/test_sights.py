from india.sights import FAMOUS, add, agreed, clean, wanted


def test_only_places_that_people_go_to_see():
    assert wanted("monument", 0.8, "India Gate")
    assert wanted("museum", 0.95, "Salar Jung Museum")
    assert wanted("stadium_arena", 0.95, "Wankhede Stadium")
    assert not wanted("stadium_arena", 0.96, "Three Ovals")
    assert not wanted("museum", 0.96, "Wood and Mouldings")
    assert not wanted("historic_site", 0.84, "Peninsula Heights East Gate")
    assert not wanted("historic_site", 0.84, "Brigade Gateway")
    assert not wanted("historic_site", 0.87, "Shiv Mahal")  # a block of flats
    assert not wanted("monument", 0.5, "India Gate")
    assert not wanted("restaurant", 1, "Fort Memorial")


def test_names_without_the_city_or_a_second_script():
    assert clean("Lotus Temple, New Delhi") == "Lotus Temple"
    assert clean("Charminar चारमीनार") == "Charminar"
    assert clean("ताज महल") == "ताज महल"


def test_a_landmark_is_there_once_and_can_be_added_again():
    old = [["Raj Path Area", "area", 77.2295, 28.6129, ""], ["Somewhere", "hospital", 77.3, 28.7, ""]]
    found = [("India Gate", 77.2295, 28.6129), ("India Gate", 77.2297, 28.613), ("India Gate Lawns", 77.2296, 28.6131), ("Red Fort, Lal Qila", 77.241, 28.6562), ("Lal Qila", 77.2415, 28.656)]
    new = add(old, found)
    assert [p[0] for p in new] == ["India Gate", "Red Fort, Lal Qila", "Raj Path Area", "Somewhere"]
    assert new[0] == ["India Gate", "landmark", 77.2295, 28.6129, "Raj Path Area"]
    assert add(new, found) == new


def test_the_place_most_agree_on():
    assert agreed([(0.9, 77.0, 28.0), (0.6, 77.2, 28.6), (0.7, 77.201, 28.6)]) == (0.7, 77.201, 28.6)
    assert agreed([]) is None


def test_every_city_has_an_airport():
    assert all(any("Airport" in n for n in names) for names in FAMOUS.values())
