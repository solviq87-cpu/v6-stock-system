"""Boundary tests for local observation logic only, no supplier calls or real receipts."""
from pathlib import Path
import runpy
import sys
import unittest
from unittest.mock import patch

scripts=Path(__file__).resolve().parents[1]/'scripts'
with patch.object(sys,'path',[str(scripts),*sys.path]):
    observe=runpy.run_path(str(scripts/'verify-shared-market.py'))['check_publication']


class SharedMarket(unittest.TestCase):
    def setUp(self):
        self.rows=[dict(ok=True,metadata=dict(verifiedLive=False,pages=2,universeSize=502,
                                               retrievedAt='same'),counts=dict(up=3,flat=2,down=497))
                   for _ in range(3)]
        self.pages=[dict(status=200,total=502,pn=str(n),rows=size,decodedSha256=str(n)*64)
                    for n,size in [(1,500),(2,2)]]

    def test_provider_absence_cannot_confirm_publication(self):
        self.assertFalse(observe([dict(ok=False)]*3,[dict(pn='1',status=502)]))

    def test_complete_and_matching(self):
        self.assertTrue(observe(self.rows,self.pages))

    def test_mixed_results_or_versions(self):
        for patch_row in (dict(ok=False),dict(metadata=dict(self.rows[0]['metadata'],retrievedAt='another')),
                          dict(counts=dict(up=2,flat=3,down=497))):
            with self.assertRaises(AssertionError):
                observe([*self.rows[:2],dict(self.rows[-1],**patch_row)],self.pages)

    def test_repeated_incomplete_or_conflicting_page(self):
        for patch_page in (dict(pn='1'),dict(decodedSha256='1'*64),dict(rows=1),dict(total=503)):
            with self.assertRaises(AssertionError):
                observe(self.rows,[self.pages[0],dict(self.pages[1],**patch_page)])


if __name__=='__main__':unittest.main()
