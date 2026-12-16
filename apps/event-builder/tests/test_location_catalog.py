import unittest
from event_extraction.services.location_catalog import parse_catalog, resolve_locations

class CatalogTests(unittest.TestCase):
    def test_strip_ids_and_keep_rooms(self):
        rows = parse_catalog('[{"locationId":1,"locationPlaceId":2,"name":"Центр","place":"Зал"},{"locationId":1,"locationPlaceId":3,"name":"Центр","place":"Кабинет"}]')
        self.assertEqual(len(rows), 2)
        self.assertEqual(set(rows[0]), {'name','address','place'})
    def test_existing_new_and_missing(self):
        catalog = parse_catalog('[{"name":"Центр","address":"Республики 1","place":"Зал"}]')
        items = [{'location': {'name':' центр ', 'address':'Республики 1','place':'зал','locationId':99}}, {'location':{'name':'Центр','address':'Республики 1','place':'Кабинет'}}, {'location':{'name':'ЦЕНТР','address':'Республики 1','place':'кабинет'}}, {'location':{}}, {'location':None}]
        new = {}
        resolve_locations(items,catalog,new)
        self.assertEqual(items[0]['location'],catalog[0])
        self.assertEqual(items[1]['location'],items[2]['location'])
        self.assertEqual(len(new),1)
        self.assertIsNone(items[3]['location'])
        self.assertIsNone(items[4]['location'])
    def test_invalid(self):
        for raw in ('{}','[1]','[{"name":true}]'):
            with self.assertRaises(ValueError): parse_catalog(raw)
    def test_empty(self):
        self.assertEqual(parse_catalog('[]'),[])
